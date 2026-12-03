-- Migration: Normalize student->group links and enforce complete multi-tenant RLS for groups, students, tests, and test_assignments
-- Safe & additive: preserves all existing data and keeps RLS enabled.

CREATE TABLE IF NOT EXISTS public.group_students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (group_id, student_id)
);

-- Backfill existing array-based student_ids into group_students without duplicates
INSERT INTO public.group_students (organization_id, group_id, student_id)
SELECT g.organization_id, g.id, sid
FROM public.groups g
CROSS JOIN LATERAL unnest(g.student_ids) AS sid
ON CONFLICT (group_id, student_id) DO NOTHING;

ALTER TABLE public.group_students ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.student_is_assigned_test(target_test_id UUID, target_org_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.test_assignments ta
    JOIN public.groups g ON g.id = ta.group_id AND g.organization_id = target_org_id
    LEFT JOIN public.group_students gs ON gs.group_id = g.id AND gs.student_id = auth.uid() AND gs.organization_id = target_org_id
    WHERE ta.test_id = target_test_id
      AND ta.organization_id = target_org_id
      AND (gs.student_id IS NOT NULL OR auth.uid() = ANY(g.student_ids))
  );
$$;

DROP POLICY IF EXISTS "org_isolation_select_orgs" ON public.organizations;
CREATE POLICY "org_isolation_select_orgs" ON public.organizations
  FOR SELECT USING (public.is_super_admin() OR public.has_org_role(id, ARRAY['center_admin', 'teacher', 'student']));

DROP POLICY IF EXISTS "org_isolation_memberships" ON public.memberships;
CREATE POLICY "org_isolation_memberships" ON public.memberships
  FOR SELECT USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher']) OR profile_id = auth.uid());

DROP POLICY IF EXISTS "org_admin_manage_memberships" ON public.memberships;
CREATE POLICY "org_admin_manage_memberships" ON public.memberships
  FOR ALL USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin']));

DROP POLICY IF EXISTS "org_isolation_groups_select" ON public.groups;
CREATE POLICY "org_isolation_groups_select" ON public.groups
  FOR SELECT USING (
    public.is_super_admin()
    OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
    OR (public.has_org_role(organization_id, ARRAY['student']) AND auth.uid() = ANY(student_ids))
  );

DROP POLICY IF EXISTS "org_admin_write_groups" ON public.groups;
CREATE POLICY "org_admin_write_groups" ON public.groups
  FOR ALL USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin']));

DROP POLICY IF EXISTS "org_isolation_group_students_select" ON public.group_students;
CREATE POLICY "org_isolation_group_students_select" ON public.group_students
  FOR SELECT USING (
    public.is_super_admin()
    OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
    OR (public.has_org_role(organization_id, ARRAY['student']) AND student_id = auth.uid())
  );

DROP POLICY IF EXISTS "org_admin_write_group_students" ON public.group_students;
CREATE POLICY "org_admin_write_group_students" ON public.group_students
  FOR ALL USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin']));

DROP POLICY IF EXISTS "org_isolation_tests_select" ON public.tests;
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

DROP POLICY IF EXISTS "org_admin_teacher_write_tests" ON public.tests;
CREATE POLICY "org_admin_teacher_write_tests" ON public.tests
  FOR ALL USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher']));

DROP POLICY IF EXISTS "org_isolation_test_assignments_select" ON public.test_assignments;
CREATE POLICY "org_isolation_test_assignments_select" ON public.test_assignments
  FOR SELECT USING (
    public.is_super_admin()
    OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher'])
    OR (
      public.has_org_role(organization_id, ARRAY['student'])
      AND public.student_is_assigned_test(test_id, organization_id)
    )
  );

DROP POLICY IF EXISTS "org_admin_teacher_write_test_assignments" ON public.test_assignments;
CREATE POLICY "org_admin_teacher_write_test_assignments" ON public.test_assignments
  FOR ALL USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher']));

DROP POLICY IF EXISTS "org_isolation_questions_select" ON public.questions;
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

DROP POLICY IF EXISTS "org_admin_teacher_write_questions" ON public.questions;
CREATE POLICY "org_admin_teacher_write_questions" ON public.questions
  FOR ALL USING (public.is_super_admin() OR public.has_org_role(organization_id, ARRAY['center_admin', 'teacher']));
