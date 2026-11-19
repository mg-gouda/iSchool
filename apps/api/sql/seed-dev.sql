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
