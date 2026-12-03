-- HAMKOR.TEST Multi-Tenant PostgreSQL & Supabase Schema with Row Level Security (RLS)
-- 18 core tables for isolated educational organizations, RBAC, test builder, server-timed exams, and SaaS billing.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Plans
CREATE TABLE IF NOT EXISTS public.plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL CHECK (code IN ('starter', 'pro', 'business')),
  name_ru TEXT NOT NULL,
  name_tg TEXT NOT NULL,
  name_en TEXT NOT NULL,
  max_students INTEGER NOT NULL,
  max_teachers INTEGER NOT NULL,
  max_tests INTEGER NOT NULL,
  analytics_enabled BOOLEAN NOT NULL DEFAULT true,
  ai_enabled BOOLEAN NOT NULL DEFAULT false,
  excel_export_enabled BOOLEAN NOT NULL DEFAULT true,
  price_label TEXT NOT NULL DEFAULT 'По запросу',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Organizations (Educational Centers)
CREATE TABLE IF NOT EXISTS public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  city TEXT,
  phone TEXT,
  email TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'pending')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Profiles (Linked to auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY,
  full_name TEXT NOT NULL,
  username TEXT UNIQUE NOT NULL,
  email TEXT,
  phone TEXT,
  global_role TEXT CHECK (global_role IN ('super_admin', 'user')) NOT NULL DEFAULT 'user',
  preferred_lang TEXT NOT NULL DEFAULT 'ru' CHECK (preferred_lang IN ('ru', 'tg', 'en')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Memberships (Multi-Tenant Role & Permissions per Organization)
CREATE TABLE IF NOT EXISTS public.memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('center_admin', 'teacher', 'student')),
  permissions JSONB NOT NULL DEFAULT '{"canPublishTests": true, "canDeleteOwnTests": true, "canManualGrade": true, "canUseAI": true}'::jsonb,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, profile_id)
);

-- 5. Subjects
CREATE TABLE IF NOT EXISTS public.subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Groups
CREATE TABLE IF NOT EXISTS public.groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  academic_year TEXT,
  student_ids UUID[] NOT NULL DEFAULT '{}',
  teacher_ids UUID[] NOT NULL DEFAULT '{}',
  subject_ids UUID[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6b. Group Students (Normalized Student -> Group link with multi-tenant isolation)
CREATE TABLE IF NOT EXISTS public.group_students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (group_id, student_id)
);

-- 7. Media
CREATE TABLE IF NOT EXISTS public.media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  uploaded_by UUID NOT NULL REFERENCES public.profiles(id),
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  storage_path TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Tests
CREATE TABLE IF NOT EXISTS public.tests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
  created_by UUID NOT NULL REFERENCES public.profiles(id),
  title TEXT NOT NULL,
  topic TEXT,
  description TEXT,
  duration_minutes INTEGER NOT NULL DEFAULT 30,
  passing_score INTEGER NOT NULL DEFAULT 60,
  max_attempts INTEGER NOT NULL DEFAULT 1,
  shuffle_questions BOOLEAN NOT NULL DEFAULT false,
  shuffle_options BOOLEAN NOT NULL DEFAULT false,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'completed', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. Questions (All 10 types)
CREATE TABLE IF NOT EXISTS public.questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  test_id UUID REFERENCES public.tests(id) ON DELETE CASCADE,
  in_question_bank BOOLEAN NOT NULL DEFAULT false,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
  question_type TEXT NOT NULL CHECK (
    question_type IN (
      'single_choice', 'multiple_choice', 'true_false', 'text_answer',
      'image_question', 'audio_question', 'listening', 'matching',
      'fill_blanks', 'ordering'
    )
  ),
  prompt TEXT NOT NULL,
  image_url TEXT,
  audio_url TEXT,
  points NUMERIC(6,2) NOT NULL DEFAULT 1,
  order_index INTEGER NOT NULL DEFAULT 0,
  correct_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  explanation TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. Question Options
CREATE TABLE IF NOT EXISTS public.question_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  pair_label TEXT,
  order_index INTEGER NOT NULL DEFAULT 0,
  is_correct BOOLEAN NOT NULL DEFAULT false
);

-- 11. Test Assignments
CREATE TABLE IF NOT EXISTS public.test_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  test_id UUID NOT NULL REFERENCES public.tests(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  assigned_by UUID NOT NULL REFERENCES public.profiles(id),
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (test_id, group_id)
);

-- 12. Test Sessions (Server-calculated timer)
CREATE TABLE IF NOT EXISTS public.test_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  test_id UUID NOT NULL REFERENCES public.tests(id) ON DELETE CASCADE,
  assignment_id UUID REFERENCES public.test_assignments(id) ON DELETE SET NULL,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  question_order UUID[] NOT NULL DEFAULT '{}',
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  submitted_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'expired'))
);

-- 13. Answers
CREATE TABLE IF NOT EXISTS public.answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES public.test_sessions(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  response_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_correct BOOLEAN,
  points_awarded NUMERIC(6,2) NOT NULL DEFAULT 0,
  needs_manual_review BOOLEAN NOT NULL DEFAULT false,
  teacher_feedback TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (session_id, question_id)
);

-- 14. Results
CREATE TABLE IF NOT EXISTS public.results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  session_id UUID UNIQUE NOT NULL REFERENCES public.test_sessions(id) ON DELETE CASCADE,
  test_id UUID NOT NULL REFERENCES public.tests(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  total_points NUMERIC(8,2) NOT NULL DEFAULT 0,
  max_points NUMERIC(8,2) NOT NULL DEFAULT 0,
  percentage NUMERIC(5,2) NOT NULL DEFAULT 0,
  correct_count INTEGER NOT NULL DEFAULT 0,
  incorrect_count INTEGER NOT NULL DEFAULT 0,
  pending_manual_count INTEGER NOT NULL DEFAULT 0,
  passed BOOLEAN NOT NULL DEFAULT false,
  graded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 15. Subscriptions
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID UNIQUE NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES public.plans(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'trial', 'past_due', 'cancelled')),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ
);

-- 16. Payments
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  subscription_id UUID REFERENCES public.subscriptions(id) ON DELETE SET NULL,
  amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('paid', 'pending', 'failed', 'refunded')),
  provider TEXT NOT NULL DEFAULT 'invoice',
  reference_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 17. Audit Logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 18. Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS across all tenant-scoped tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Helper functions for RLS
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND global_role = 'super_admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_org_role(org_id UUID, allowed_roles TEXT[])
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.memberships
    WHERE organization_id = org_id
      AND profile_id = auth.uid()
      AND status = 'active'
      AND role = ANY(allowed_roles)
  );
$$;

CREATE OR REPLACE FUNCTION public.student_is_assigned_test(target_test_id UUID, target_org_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_org_role(target_org_id, ARRAY['student'])
    AND EXISTS (
      SELECT 1
      FROM public.tests t
      JOIN public.test_assignments ta
        ON ta.test_id = t.id
       AND ta.organization_id = target_org_id
      JOIN public.groups g
        ON g.id = ta.group_id
       AND g.organization_id = target_org_id
      LEFT JOIN public.group_students gs
        ON gs.group_id = g.id
       AND gs.student_id = auth.uid()
       AND gs.organization_id = target_org_id
      WHERE t.id = target_test_id
        AND t.organization_id = target_org_id
        AND t.status = 'published'
        AND (gs.student_id IS NOT NULL OR auth.uid() = ANY(g.student_ids))
    );
$$;

-- Safe RPC for students to fetch session questions without exposing answer keys
CREATE OR REPLACE FUNCTION public.get_student_exam_questions(p_session_id UUID)
RETURNS TABLE (
  id UUID,
  question_type TEXT,
  prompt TEXT,
  image_url TEXT,
  audio_url TEXT,
  points NUMERIC,
  order_index INTEGER,
  options JSONB
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    q.id,
    q.question_type,
    q.prompt,
    q.image_url,
    q.audio_url,
    q.points,
    q.order_index,
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', qo.id,
            'label', qo.label,
            'orderIndex', qo.order_index
          )
          ORDER BY qo.order_index
        )
        FROM public.question_options qo
        WHERE qo.question_id = q.id
          AND qo.organization_id = q.organization_id
      ),
      '[]'::jsonb
    ) AS options
  FROM public.test_sessions ts
  JOIN public.questions q
    ON q.test_id = ts.test_id
   AND q.organization_id = ts.organization_id
  WHERE ts.id = p_session_id
    AND ts.student_id = auth.uid()
    AND public.has_org_role(ts.organization_id, ARRAY['student'])
    AND public.student_is_assigned_test(ts.test_id, ts.organization_id)
  ORDER BY q.order_index;
$$;

-- Tenant isolation policies
CREATE POLICY "profiles_select_policy" ON public.profiles
  FOR SELECT USING (
    public.is_super_admin()
    OR id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.memberships m_target
      JOIN public.memberships m_actor
        ON m_actor.organization_id = m_target.organization_id
      WHERE m_target.profile_id = profiles.id
        AND m_actor.profile_id = auth.uid()
        AND m_actor.status = 'active'
        AND m_actor.role IN ('center_admin', 'teacher')
    )
  );

CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

CREATE POLICY "org_isolation_select_orgs" ON public.organizations
  FOR SELECT USING (public.is_super_admin() OR public.has_org_role(id, ARRAY['center_admin', 'teacher', 'student']));

CREATE POLICY "org_isolation_memberships" ON public.memberships
  FOR SELECT USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher']) OR profile_id = auth.uid());

CREATE POLICY "org_admin_manage_memberships" ON public.memberships
  FOR ALL USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin']));

CREATE POLICY "org_isolation_select" ON public.subjects
  FOR SELECT USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher', 'student']));

CREATE POLICY "org_admin_teacher_write_subjects" ON public.subjects
  FOR ALL USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher']));

CREATE POLICY "org_isolation_groups_select" ON public.groups
  FOR SELECT USING (
    public.is_super_admin()
    OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
    OR (
      public.has_org_role(organization_id, ARRAY['student'])
      AND (
        auth.uid() = ANY(student_ids)
        OR EXISTS (
          SELECT 1 FROM public.group_students gs
          WHERE gs.group_id = groups.id
            AND gs.organization_id = groups.organization_id
            AND gs.student_id = auth.uid()
        )
      )
    )
  );

CREATE POLICY "org_admin_write_groups" ON public.groups
  FOR ALL USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin']));

CREATE POLICY "org_isolation_group_students_select" ON public.group_students
  FOR SELECT USING (
    public.is_super_admin()
    OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
    OR (public.has_org_role(organization_id, ARRAY['student']) AND student_id = auth.uid())
  );

CREATE POLICY "org_admin_write_group_students" ON public.group_students
  FOR ALL USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin']));

CREATE POLICY "org_isolation_media_select" ON public.media
  FOR SELECT USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher', 'student']));

CREATE POLICY "org_admin_teacher_write_media" ON public.media
  FOR ALL USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher']));

CREATE POLICY "org_isolation_tests_select" ON public.tests
  FOR SELECT USING (
    public.is_super_admin()
    OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
    OR (
      public.has_org_role(organization_id, ARRAY['student'])
      AND status = 'published'
      AND public.student_is_assigned_test(id, organization_id)
    )
  );

CREATE POLICY "org_admin_teacher_write_tests" ON public.tests
  FOR ALL USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher']));

CREATE POLICY "org_isolation_test_assignments_select" ON public.test_assignments
  FOR SELECT USING (
    public.is_super_admin()
    OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
    OR (
      public.has_org_role(organization_id, ARRAY['student'])
      AND public.student_is_assigned_test(test_id, organization_id)
    )
  );

CREATE POLICY "org_admin_teacher_write_test_assignments" ON public.test_assignments
  FOR ALL USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher']));

CREATE POLICY "org_isolation_questions_select" ON public.questions
  FOR SELECT USING (
    public.is_super_admin()
    OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
    OR (
      public.has_org_role(organization_id, ARRAY['student'])
      AND test_id IS NOT NULL
      AND public.student_is_assigned_test(test_id, organization_id)
    )
  );

CREATE POLICY "org_admin_teacher_write_questions" ON public.questions
  FOR ALL USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher']));

CREATE POLICY "students_cannot_read_correct_answers" ON public.question_options
  FOR SELECT USING (
    public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
  );

CREATE POLICY "org_admin_teacher_write_question_options" ON public.question_options
  FOR ALL USING (
    public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
  );

-- Test Sessions: Student select, insert (for assigned published test in active window), and update own in_progress session
CREATE POLICY "student_own_sessions" ON public.test_sessions
  FOR SELECT USING (
    public.is_super_admin()
    OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
    OR (public.has_org_role(organization_id, ARRAY['student']) AND student_id = auth.uid())
  );

CREATE POLICY "student_insert_own_sessions" ON public.test_sessions
  FOR INSERT WITH CHECK (
    public.is_super_admin()
    OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
    OR (
      public.has_org_role(organization_id, ARRAY['student'])
      AND student_id = auth.uid()
      AND public.student_is_assigned_test(test_id, organization_id)
      AND EXISTS (
        SELECT 1 FROM public.tests t
        WHERE t.id = test_id
          AND t.organization_id = organization_id
          AND t.status = 'published'
          AND (t.starts_at IS NULL OR t.starts_at <= now())
          AND (t.ends_at IS NULL OR t.ends_at >= now())
      )
    )
  );

CREATE POLICY "student_update_own_sessions" ON public.test_sessions
  FOR UPDATE USING (
    public.is_super_admin()
    OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
    OR (public.has_org_role(organization_id, ARRAY['student']) AND student_id = auth.uid() AND status = 'in_progress')
  )
  WITH CHECK (
    public.is_super_admin()
    OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
    OR (public.has_org_role(organization_id, ARRAY['student']) AND student_id = auth.uid())
  );

-- Answers: Student select/insert/update own answers for in-progress sessions
CREATE POLICY "student_own_answers_select" ON public.answers
  FOR SELECT USING (
    public.is_super_admin()
    OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
    OR (
      public.has_org_role(organization_id, ARRAY['student'])
      AND EXISTS (
        SELECT 1 FROM public.test_sessions ts
        WHERE ts.id = answers.session_id
          AND ts.organization_id = answers.organization_id
          AND ts.student_id = auth.uid()
      )
    )
  );

CREATE POLICY "student_own_answers_insert" ON public.answers
  FOR INSERT WITH CHECK (
    public.is_super_admin()
    OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
    OR (
      public.has_org_role(organization_id, ARRAY['student'])
      AND EXISTS (
        SELECT 1 FROM public.test_sessions ts
        WHERE ts.id = answers.session_id
          AND ts.organization_id = answers.organization_id
          AND ts.student_id = auth.uid()
          AND ts.status = 'in_progress'
      )
    )
  );

CREATE POLICY "student_own_answers_update" ON public.answers
  FOR UPDATE USING (
    public.is_super_admin()
    OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
    OR (
      public.has_org_role(organization_id, ARRAY['student'])
      AND EXISTS (
        SELECT 1 FROM public.test_sessions ts
        WHERE ts.id = answers.session_id
          AND ts.organization_id = answers.organization_id
          AND ts.student_id = auth.uid()
          AND ts.status = 'in_progress'
      )
    )
  )
  WITH CHECK (
    public.is_super_admin()
    OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
    OR (
      public.has_org_role(organization_id, ARRAY['student'])
      AND EXISTS (
        SELECT 1 FROM public.test_sessions ts
        WHERE ts.id = answers.session_id
          AND ts.organization_id = answers.organization_id
          AND ts.student_id = auth.uid()
          AND ts.status = 'in_progress'
      )
    )
  );

CREATE POLICY "student_own_results" ON public.results
  FOR SELECT USING (
    public.is_super_admin()
    OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
    OR (public.has_org_role(organization_id, ARRAY['student']) AND student_id = auth.uid())
  );

CREATE POLICY "org_admin_teacher_write_results" ON public.results
  FOR ALL USING (
    public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
  );

CREATE POLICY "notifications_own_select" ON public.notifications
  FOR SELECT USING (public.is_super_admin() OR recipient_id = auth.uid());

CREATE POLICY "notifications_own_update" ON public.notifications
  FOR UPDATE USING (recipient_id = auth.uid())
  WITH CHECK (recipient_id = auth.uid());
