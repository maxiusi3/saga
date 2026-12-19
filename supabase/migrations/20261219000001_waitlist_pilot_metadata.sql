BEGIN;

ALTER TABLE public.waitlist_signups
  ADD COLUMN IF NOT EXISTS locale TEXT,
  ADD COLUMN IF NOT EXISTS entry_path TEXT,
  ADD COLUMN IF NOT EXISTS utm_source TEXT,
  ADD COLUMN IF NOT EXISTS utm_medium TEXT,
  ADD COLUMN IF NOT EXISTS utm_campaign TEXT,
  ADD COLUMN IF NOT EXISTS storyteller_relation TEXT;

COMMENT ON COLUMN public.waitlist_signups.locale IS '提交时的界面语言（如 en, zh-CN）';
COMMENT ON COLUMN public.waitlist_signups.entry_path IS '提交入口页面路径';
COMMENT ON COLUMN public.waitlist_signups.utm_source IS 'UTM 来源参数';
COMMENT ON COLUMN public.waitlist_signups.utm_medium IS 'UTM 媒介参数';
COMMENT ON COLUMN public.waitlist_signups.utm_campaign IS 'UTM 活动参数';
COMMENT ON COLUMN public.waitlist_signups.storyteller_relation IS '计划记录的讲述者关系（如 mom, dad, grandmother）';

COMMIT;
