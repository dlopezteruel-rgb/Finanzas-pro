-- Metadata inventory only. Roles may not exist yet. No passwords, queries or user data.
BEGIN READ ONLY;
SELECT jsonb_build_object(
  'login',session_user,'role',current_user,'database',current_database(),
  'serverVersion',current_setting('server_version_num'),
  'roles',(SELECT coalesce(jsonb_agg(jsonb_build_object(
    'name',rolname,'superuser',rolsuper,'bypassrls',rolbypassrls,
    'createDb',rolcreatedb,'createRole',rolcreaterole,'replication',rolreplication,
    'inherit',rolinherit,'login',rolcanlogin)),'[]') FROM pg_roles
    WHERE rolname IN ('neondb_owner','finanzas_migrator','finanzas_runtime','neon_superuser')),
  'memberships',(WITH RECURSIVE reachable(start_role,role_id) AS (
    SELECT oid,oid FROM pg_roles WHERE rolname IN ('neondb_owner','finanzas_migrator','finanzas_runtime')
    UNION SELECT r.start_role,m.roleid FROM reachable r JOIN pg_auth_members m ON m.member=r.role_id)
    SELECT coalesce(jsonb_agg(jsonb_build_object('start',r.start_role::regrole::text,
      'member',m.member::regrole::text,'role',m.roleid::regrole::text,
      'inherit',m.inherit_option,'set',m.set_option,'admin',m.admin_option)),'[]')
    FROM reachable r JOIN pg_auth_members m ON m.member=r.role_id),
  'databaseOwner',(SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()),
  'databaseAcl',(SELECT coalesce(jsonb_agg(jsonb_build_object(
    'grantee',CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,
    'privilege',a.privilege_type,'grantable',a.is_grantable)),'[]')
    FROM pg_database d CROSS JOIN LATERAL aclexplode(coalesce(d.datacl,acldefault('d',d.datdba))) a
    WHERE d.datname=current_database()),
  'schemas',(SELECT coalesce(jsonb_agg(jsonb_build_object('name',nspname,'owner',pg_get_userbyid(nspowner))),'[]')
    FROM pg_namespace WHERE nspname IN ('public','finanzas')),
  'restrictedPrivileges',(SELECT coalesce(jsonb_agg(jsonb_build_object(
    'name',r.rolname,'connect',has_database_privilege(r.oid,current_database(),'CONNECT'),
    'databaseCreate',has_database_privilege(r.oid,current_database(),'CREATE'),
    'temp',has_database_privilege(r.oid,current_database(),'TEMP'),
    'publicCreate',has_schema_privilege(r.oid,'public','CREATE'),
    'ownedDatabases',(SELECT count(*) FROM pg_database WHERE datdba=r.oid),
    'ownedSchemas',(SELECT count(*) FROM pg_namespace WHERE nspowner=r.oid),
    'ownedObjects',(SELECT count(*) FROM pg_class WHERE relowner=r.oid),
    'ownedFunctions',(SELECT count(*) FROM pg_proc WHERE proowner=r.oid))),'[]')
    FROM pg_roles r WHERE rolname IN ('finanzas_migrator','finanzas_runtime')),
  'otherSessionCount',(SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()));
COMMIT;
