export interface DashboardProjectSummary {
  id: string
  story_count: number
}

export type DashboardFocus =
  | {
      kind: 'first_story'
      primaryHref: string
      secondaryHref: string
    }
  | {
      kind: 'record_invited' | 'record_first' | 'record_next'
      projectId: string
      primaryHref: string
      secondaryHref: string
    }

export function deriveDashboardFocus({
  ownedProjects,
  participatingProjects,
}: {
  ownedProjects: DashboardProjectSummary[]
  participatingProjects: DashboardProjectSummary[]
}): DashboardFocus {
  const emptyParticipating = participatingProjects.find((p) => p.story_count === 0)
  if (emptyParticipating) {
    return {
      kind: 'record_invited',
      projectId: emptyParticipating.id,
      primaryHref: `/dashboard/projects/${emptyParticipating.id}/record`,
      secondaryHref: `/dashboard/projects/${emptyParticipating.id}`,
    }
  }

  const emptyOwned = ownedProjects.find((p) => p.story_count === 0)
  if (emptyOwned) {
    return {
      kind: 'record_first',
      projectId: emptyOwned.id,
      primaryHref: `/dashboard/projects/${emptyOwned.id}/record`,
      secondaryHref: `/dashboard/projects/${emptyOwned.id}`,
    }
  }

  const active = participatingProjects[0] ?? ownedProjects[0]
  if (active) {
    return {
      kind: 'record_next',
      projectId: active.id,
      primaryHref: `/dashboard/projects/${active.id}/record`,
      secondaryHref: `/dashboard/projects/${active.id}`,
    }
  }

  return {
    kind: 'first_story',
    primaryHref: '/first-story',
    secondaryHref: '/#pilot-apply',
  }
}
