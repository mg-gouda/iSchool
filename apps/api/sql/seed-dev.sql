-- DEV ONLY. Two tenants, one login each; subs match infra/keycloak/ischool-realm.json user ids.
insert into core.tenant (id, name, slug) values
  ('10000000-0000-4000-8000-000000000001', 'Demo Schools Group', 'demo'),
  ('10000000-0000-4000-8000-000000000002', 'Other Schools Group', 'other')
on conflict do nothing;

insert into core.school (id, tenant_id, name, name_ar, curriculum) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Demo International School', 'مدرسة ديمو الدولية', 'igcse'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'Other National School', 'مدرسة أخرى الرسمية', 'national')
on conflict do nothing;

insert into core.person (id, tenant_id, full_name, email) values
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Demo Admin', 'admin@demo.school'),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'Other Teacher', 'teacher@other.school')
on conflict do nothing;

insert into core.account (tenant_id, person_id, keycloak_sub) values
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002')
on conflict do nothing;

insert into core.role_assignment (tenant_id, person_id, role, school_id) values
  ('10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'tenant_admin', null),
  ('10000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000002', 'teacher', '20000000-0000-4000-8000-000000000002')
on conflict do nothing;

-- Demo school structure: 2026–27, KG1–Grade 6, core subjects.
insert into core.academic_year (id, tenant_id, school_id, name, starts_on, ends_on) values
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '2026–27', '2026-09-13', '2027-06-24')
on conflict do nothing;

insert into core.term (tenant_id, academic_year_id, name, starts_on, ends_on)
select '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', n, s::date, e::date
from (values ('Term 1', '2026-09-13', '2027-01-21'), ('Term 2', '2027-02-07', '2027-06-24')) v(n, s, e)
where not exists (select 1 from core.term where academic_year_id = '40000000-0000-4000-8000-000000000001');

insert into core.grade_level (tenant_id, school_id, name, ordinal)
select '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', n, o
from (values ('KG1', -1), ('KG2', 0), ('Grade 1', 1), ('Grade 2', 2), ('Grade 3', 3), ('Grade 4', 4), ('Grade 5', 5), ('Grade 6', 6)) v(n, o)
on conflict do nothing;

insert into core.subject (tenant_id, school_id, code, name, name_ar)
select '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', c, n, a
from (values ('ARAB', 'Arabic', 'اللغة العربية'), ('ENG', 'English', 'اللغة الإنجليزية'), ('MATH', 'Mathematics', 'الرياضيات'), ('SCI', 'Science', 'العلوم')) v(c, n, a)
on conflict do nothing;

-- Demo bell schedule: Sun–Thu, 7 × 45-min periods with a break after period 3.
insert into sms.school_week (tenant_id, school_id, days)
values ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '{0,1,2,3,4}')
on conflict do nothing;

insert into sms.period (tenant_id, school_id, name, starts_at, ends_at, ordinal)
select '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Period ' || o, s::time, e::time, o
from (values (1, '08:00', '08:45'), (2, '08:50', '09:35'), (3, '09:40', '10:25'), (4, '10:45', '11:30'), (5, '11:35', '12:20'), (6, '12:25', '13:10'), (7, '13:15', '14:00')) v(o, s, e)
on conflict do nothing;
