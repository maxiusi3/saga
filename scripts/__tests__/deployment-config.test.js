const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const assert = require('node:assert/strict')
const yaml = require('js-yaml')

const rootDir = path.resolve(__dirname, '../..')

function read(relativePath) {
  return fs.readFileSync(path.join(rootDir, relativePath), 'utf8')
}

function readJson(relativePath) {
  return JSON.parse(read(relativePath))
}

test('trusted invitation RPC schema is exposed while entitlement tables stay private', () => {
  const schemas = JSON.parse(read('supabase/config.toml').match(/^schemas = (\[.*\])$/m)[1])
  assert.ok(schemas.includes('invitation_candidate'))
  assert.ok(!schemas.includes('entitlement_candidate'))
})

function workflow() {
  return yaml.load(read('.github/workflows/deploy.yml'))
}

function job(id) {
  const jobs = workflow().jobs || {}
  assert.ok(jobs[id], `expected GitHub Actions job "${id}" to exist`)
  return jobs[id]
}

function stepRuns(jobConfig, commandFragment) {
  return (jobConfig.steps || []).some((step) =>
    typeof step.run === 'string' && step.run.includes(commandFragment),
  )
}

function stepUses(jobConfig, actionName) {
  return (jobConfig.steps || []).some((step) =>
    typeof step.uses === 'string' && step.uses.startsWith(actionName),
  )
}

function stepsMatching(jobConfig, commandFragment) {
  return (jobConfig.steps || []).filter((step) =>
    typeof step.run === 'string' && step.run.includes(commandFragment),
  )
}

test('GitHub Actions separates CI, Vercel preview, Supabase production, and Vercel production jobs', () => {
  const permissions = workflow().permissions || {}
  assert.equal(permissions.contents, 'read')
  assert.equal(permissions['pull-requests'], 'write')
  assert.equal(permissions.issues, 'write')
  assert.equal(permissions.deployments, 'write')

  const ci = job('ci')
  assert.equal(ci['runs-on'], 'ubuntu-latest')
  assert.ok(stepUses(ci, 'actions/checkout@v7'))
  assert.ok(stepUses(ci, 'actions/setup-node@v7'))
  assert.ok(stepRuns(ci, 'npm ci'))
  assert.ok(stepRuns(ci, 'npm run test:infra'))
  assert.ok(stepRuns(ci, 'npm run type-check'))
  assert.ok(stepRuns(ci, 'npm run lint'))
  assert.ok(stepRuns(ci, 'npm test --workspace=packages/web -- --runInBand'))

  const preview = job('vercel-preview')
  assert.equal(preview.needs, 'ci')
  assert.match(String(preview.if), /pull_request/)
  assert.ok(stepRuns(preview, 'vercel pull --yes --environment=preview'))
  assert.ok(stepRuns(preview, 'REQUIRE_ISOLATED_PREVIEW_DB'))
  assert.ok(stepRuns(preview, 'vercel deploy --yes'))
  for (const step of [
    ...stepsMatching(preview, 'vercel pull --yes --environment=preview'),
    ...stepsMatching(preview, 'vercel deploy --yes'),
  ]) {
    assert.notEqual(step['working-directory'], 'packages/web')
  }

  const database = job('supabase-production')
  assert.equal(database.needs, 'ci')
  assert.match(String(database.if), /refs\/heads\/main/)
  assert.ok(stepUses(database, 'supabase/setup-cli@v3'))
  assert.ok(stepRuns(database, 'supabase db push --linked'))

  const production = job('vercel-production')
  assert.deepEqual(production.needs, ['ci', 'supabase-production'])
  assert.match(String(production.if), /refs\/heads\/main/)
  assert.ok(stepRuns(production, 'vercel pull --yes --environment=production'))
  assert.ok(stepRuns(production, 'vercel deploy --prod --yes'))
  for (const step of [
    ...stepsMatching(production, 'vercel pull --yes --environment=production'),
    ...stepsMatching(production, 'vercel deploy --prod --yes'),
  ]) {
    assert.notEqual(step['working-directory'], 'packages/web')
  }
  assert.ok(stepRuns(production, 'smoke-check-production.mjs'))
  assert.ok(stepRuns(production, 'https://yoursaga.de5.net'))
  assert.ok(
    !stepRuns(production, 'steps.deploy.outputs.url'),
    'production smoke check should target the public canonical domain, not SSO-protected *.vercel.app URLs',
  )
})

test('GitHub Actions schedules daily production health check and Supabase keep-alive', () => {
  const keepalive = yaml.load(read('.github/workflows/health-keepalive.yml'))
  assert.ok(Array.isArray(keepalive.on?.schedule), 'expected schedule array in health-keepalive.yml')
  assert.ok(
    keepalive.on.schedule.some((entry) => typeof entry.cron === 'string' && entry.cron.trim().length > 0),
    'expected non-empty cron schedule in health-keepalive.yml',
  )
  assert.ok('workflow_dispatch' in (keepalive.on || {}), 'expected workflow_dispatch trigger')
  const jobConfig = keepalive.jobs?.['health-keepalive']
  assert.ok(jobConfig, 'expected health-keepalive job')
  assert.ok(stepRuns(jobConfig, 'smoke-check-production.mjs'))
})

test('GitHub Actions workflows do not reference deprecated Node 20 action majors', () => {
  const workflowsDir = path.join(rootDir, '.github/workflows')
  const files = fs.readdirSync(workflowsDir).filter((file) => /\.ya?ml$/.test(file))
  const deprecatedRefs = [
    'actions/checkout@v4',
    'actions/setup-node@v4',
    'actions/github-script@v7',
    'supabase/setup-cli@v1',
  ]
  for (const file of files) {
    const content = read(`.github/workflows/${file}`)
    for (const ref of deprecatedRefs) {
      assert.ok(
        !content.includes(ref),
        `${file} must not reference deprecated Node 20 action ${ref}`,
      )
    }
  }
})

test('Vercel project config builds the web workspace from the monorepo root and defines cron jobs', () => {
  const config = readJson('packages/web/vercel.json')

  assert.equal(config.framework, 'nextjs')
  assert.equal(config.installCommand, 'cd ../.. && npm ci')
  assert.equal(config.buildCommand, 'cd ../.. && npm run build:vercel')
  assert.equal(config.outputDirectory, '.next')
  assert.deepEqual(config.git, { deploymentEnabled: false })
  assert.ok(Array.isArray(config.crons), 'expected crons array')
  assert.deepEqual(config.crons, [
    {
      path: '/api/admin/cleanup-invitations',
      schedule: '0 9 * * *',
    },
  ])
})

test('Supabase CLI migrations contain the shipped database scripts in dependency order', () => {
  const migrationsDir = path.join(rootDir, 'supabase/migrations')
  const migrations = fs.readdirSync(migrationsDir).filter((file) => file.endsWith('.sql')).sort()

  assert.deepEqual(migrations, [
    '20250731012532_remote_history_placeholder.sql',
    '20250731015259_remote_history_placeholder.sql',
    '20250802015525_remote_history_placeholder.sql',
    '20250802015612_remote_history_placeholder.sql',
    '20260611000000_agent_phase1.sql',
    '20260612000000_agent_phase2_public_archive.sql',
    '20260621000000_storage_policies.sql',
    '20260625081000_dashboard_support_tables.sql',
    '20261006000001_fix_wallet_rls_and_rpcs.sql',
    '20261007000001_create_waitlist.sql',
    '20261007000002_improve_storage_rls.sql',
    '20261024000001_p1_foundation_and_reconciliation.sql',
    '20261024000002_p2_transcript_provenance_and_review.sql',
    '20261024000003_p3_archive_search_and_entitlements.sql',
    '20261024000004_p4_pilot_cohort_and_g4_analytics.sql',
    '20261029000001_operational_snapshot.sql',
    '20261029000002_export_observations.sql',
    '20261030000001_upload_observations.sql',
    '20261030000002_deployment_collection_coverage.sql',
    '20261102000001_recording_seal_manifest.sql',
    '20261103000001_recording_worker_leases.sql',
    '20261103000002_recording_output_candidates.sql',
    '20261104000001_recording_job_finalization.sql',
    '20261105000001_recording_session_snapshot.sql',
    '20261106000001_recording_story_save.sql',
    '20261106000002_media_deletion_capture.sql',
    '20261106000003_recording_seal_deletion_fence.sql',
    '20261106000004_media_deletion_leases.sql',
    '20261107000001_legacy_compatibility_acl.sql',
    '20261109000001_media_deletion_execution.sql',
    '20261109000002_story_content_deletion.sql',
    '20261110000001_story_review_workflow.sql',
    '20261111000001_publication_delivery.sql',
    '20261111000002_authoritative_search.sql',
    '20261111000003_payment_orders.sql',
    '20261111000004_pilot_observation_ledger.sql',
    '20261113000001_processing_recovery.sql',
    '20261113000002_story_ai_edit.sql',
    '20261113000003_semantic_sources.sql',
    '20261113000004_hosting_reminders.sql',
    '20261219000001_waitlist_pilot_metadata.sql',
  ])

  assert.equal(
    read('supabase/migrations/20260611000000_agent_phase1.sql'),
    read('packages/web/supabase/agent-phase1.sql'),
  )
  assert.equal(
    read('supabase/migrations/20260612000000_agent_phase2_public_archive.sql'),
    read('packages/web/supabase/agent-phase2-public-archive.sql'),
  )
  assert.equal(
    read('supabase/migrations/20260621000000_storage_policies.sql'),
    read('packages/web/supabase/storage-policies.sql'),
  )

  const dashboardSql = read('supabase/migrations/20260625081000_dashboard_support_tables.sql')
  assert.match(dashboardSql, /create table if not exists public\.notifications/)
  assert.match(dashboardSql, /create policy "wallet_insert_self"/)
})

test('storage policy migration can run after policies already exist', () => {
  const storageSql = read('supabase/migrations/20260621000000_storage_policies.sql')

  for (const policyName of [
    'Users can upload files to their own folders',
    'Users can view their own files',
    'Users can update their own files',
    'Users can delete their own files',
    'Project members can view project files',
    'Project facilitators can upload project files',
    'Storytellers can upload story files',
  ]) {
    assert.match(
      storageSql,
      new RegExp(`DROP POLICY IF EXISTS "${policyName}" ON storage\\.objects;`),
      `${policyName} should be dropped before create for repeatable deploys`,
    )
  }

  assert.doesNotMatch(
    storageSql,
    /^ALTER TABLE storage\.objects ENABLE ROW LEVEL SECURITY;$/m,
    'managed Supabase projects do not allow postgres to alter storage.objects ownership-level settings',
  )
  assert.match(
    storageSql,
    /Skipping storage\.objects RLS enablement/,
    'storage migration should document why storage.objects RLS enablement is skipped',
  )
  for (const managedStorageStatement of [
    'CREATE OR REPLACE FUNCTION storage.get_file_path_parts',
    'CREATE OR REPLACE FUNCTION storage.user_can_access_project',
    'CREATE INDEX IF NOT EXISTS idx_storage_objects_bucket_user',
    'COMMENT ON TABLE storage.objects',
  ]) {
    assert.doesNotMatch(
      storageSql,
      new RegExp(managedStorageStatement.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'),
      'storage migration should not modify Supabase-owned storage schema objects',
    )
  }
})

test('environment example files document required deployment variables without real secrets', () => {
  const examples = ['.env.production.example', 'packages/web/.env.example']
  const forbiddenPatterns = [
    /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/,
    /sk-or-v1-[A-Za-z0-9]+/,
    /encdblxyxztvfxotfuyh/,
  ]

  for (const file of examples) {
    const content = read(file)
    for (const pattern of forbiddenPatterns) {
      assert.doesNotMatch(content, pattern, `${file} contains a real-looking secret or project id`)
    }
  }

  const productionExample = read('.env.production.example')
  for (const key of [
    'NEXT_PUBLIC_SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
    'TEXT_API_KEY',
    'TEXT_API_BASE_URL',
    'TEXT_MODEL',
    'SILICONFLOW_API_KEY',
    'STRIPE_SECRET_KEY',
    'ADMIN_CRON_SECRET',
    'NEXT_PUBLIC_WEB_URL',
    'NEXT_PUBLIC_SITE_URL',
    'MEDIA_ASSETS_ENABLED',
    'INVITATION_TRANSACTIONS_ENABLED',
    'INVITATION_MANAGEMENT_ENABLED',
  ]) {
    assert.match(productionExample, new RegExp(`^${key}=`, 'm'), `${key} missing from production env example`)
  }
})

test('deployment runbook lists GitHub secrets, Vercel variables, and Supabase migration flow', () => {
  const runbook = read('docs/deployment/github-vercel-supabase.md')

  for (const text of [
    'VERCEL_TOKEN',
    'VERCEL_ORG_ID',
    'VERCEL_PROJECT_ID',
    'SUPABASE_ACCESS_TOKEN',
    'SUPABASE_DB_PASSWORD',
    'supabase db push --linked',
    'vercel pull --yes --environment=production',
    'NEXT_PUBLIC_SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
  ]) {
    assert.match(runbook, new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  }
})

test('Supabase restore tooling bootstraps the current app schema before migrations', () => {
  const bootstrapSql = read('supabase/bootstrap/20260624000000_app_base_schema.sql')
  const restoreScript = read('scripts/supabase/restore-new-project.sh')
  const runbook = read('docs/deployment/supabase-new-project-restore.md')

  for (const tableName of [
    'profiles',
    'projects',
    'project_roles',
    'stories',
    'interactions',
    'user_resource_wallets',
    'seat_transactions',
    'invitations',
    'chapters',
    'prompts',
    'project_prompt_state',
    'privacy_agreements',
  ]) {
    assert.match(
      bootstrapSql,
      new RegExp(`create table if not exists public\\.${tableName}\\b`, 'i'),
      `base schema should create public.${tableName}`,
    )
  }

  for (const text of [
    'alter table public.projects add column if not exists name text',
    'alter table public.stories add column if not exists user_id uuid',
    'create or replace function public.create_project_with_role',
    'create policy "projects_select_members"',
  ]) {
    assert.match(bootstrapSql, new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'))
  }

  assert.match(restoreScript, /psql "\$DATABASE_URL" -v ON_ERROR_STOP=0 -f "\$BACKUP_FILE"/)
  assert.match(restoreScript, /supabase\/bootstrap\/20260624000000_app_base_schema\.sql/)
  assert.match(restoreScript, /for migration in supabase\/migrations\/\*\.sql; do/)
  assert.match(restoreScript, /psql "\$DATABASE_URL" -v ON_ERROR_STOP=1 -f "\$migration"/)

  for (const text of [
    'db_cluster-08-08-2025@05-34-47.backup',
    'DATABASE_URL',
    'restore-new-project.sh',
    'Supabase Dashboard > Project Settings > Database',
    'rotate',
  ]) {
    assert.match(runbook, new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'))
  }
})
