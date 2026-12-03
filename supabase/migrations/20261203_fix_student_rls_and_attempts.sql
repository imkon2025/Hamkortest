-- Migration: Fix student test-taking RLS policies (test_sessions, answers, profiles, groups, question_options, results, media, notifications)
-- Idempotent and safe: preserves existing data, keeps RLS enabled on all tables, and uses existing table names.

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Harden student_is_assigned_test to enforce active student role + published test + group assignment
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

-- Safe RPC for students to load exam questions + options without correct answers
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

-- Profiles RLS
DROP POLICY IF EXISTS "profiles_select_policy" ON public.profiles;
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

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- Groups: allow student select via either groups.student_ids or group_students
DROP POLICY IF EXISTS "org_isolation_groups_select" ON public.groups;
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

-- Media
DROP POLICY IF EXISTS "org_isolation_media_select" ON public.media;
CREATE POLICY "org_isolation_media_select" ON public.media
  FOR SELECT USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher', 'student']));

DROP POLICY IF EXISTS "org_admin_teacher_write_media" ON public.media;
CREATE POLICY "org_admin_teacher_write_media" ON public.media
  FOR ALL USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher']));

-- Question options write for staff
DROP POLICY IF EXISTS "org_admin_teacher_write_question_options" ON public.question_options;
CREATE POLICY "org_admin_teacher_write_question_options" ON public.question_options
  FOR ALL USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher']));

-- Test Sessions: fix missing INSERT & UPDATE policies for authenticated students
DROP POLICY IF EXISTS "student_own_sessions" ON public.test_sessions;
CREATE POLICY "student_own_sessions" ON public.test_sessions
  FOR SELECT USING (
    public.is_super_admin()
    OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
    OR (public.has_org_role(organization_id, ARRAY['student']) AND student_id = auth.uid())
  );

DROP POLICY IF EXISTS "student_insert_own_sessions" ON public.test_sessions;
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

DROP POLICY IF EXISTS "student_update_own_sessions" ON public.test_sessions;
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

-- Answers: fix zero-policy lockout on public.answers
DROP POLICY IF EXISTS "student_own_answers_select" ON public.answers;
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

DROP POLICY IF EXISTS "student_own_answers_insert" ON public.answers;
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

DROP POLICY IF EXISTS "student_own_answers_update" ON public.answers;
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

-- Results
DROP POLICY IF EXISTS "student_own_results" ON public.results;
CREATE POLICY "student_own_results" ON public.results
  FOR SELECT USING (
    public.is_super_admin()
    OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
    OR (public.has_org_role(organization_id, ARRAY['student']) AND student_id = auth.uid())
  );

DROP POLICY IF EXISTS "org_admin_teacher_write_results" ON public.results;
CREATE POLICY "org_admin_teacher_write_results" ON public.results
  FOR ALL USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher']));

-- Notifications
DROP POLICY IF EXISTS "notifications_own_select" ON public.notifications;
CREATE POLICY "notifications_own_select" ON public.notifications
  FOR SELECT USING (public.is_super_admin() OR recipient_id = auth.uid());

DROP POLICY IF EXISTS "notifications_own_update" ON public.notifications;
CREATE POLICY "notifications_own_update" ON public.notifications
  FOR UPDATE USING (recipient_id = auth.uid())
  WITH CHECK (recipient_id = auth.uid());
