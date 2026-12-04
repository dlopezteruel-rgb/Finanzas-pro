-- Candidate migration: validated locally; NOT part of the deployed 001 checksum.
-- Apply as finanzas_migrator after 001. No auto-import of browser/native data.
CREATE FUNCTION finanzas.resolve_identity(p_issuer text,p_subject text)
RETURNS TABLE(user_id uuid,authorization_epoch bigint)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT u.id,u.authorization_epoch FROM finanzas.external_identity i
 JOIN finanzas.app_user u ON u.id=i.user_id
 WHERE i.issuer=p_issuer AND i.subject=p_subject AND u.status='active'
 FOR SHARE OF i,u
$$;
REVOKE ALL ON FUNCTION finanzas.resolve_identity(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION finanzas.resolve_identity(text,text) TO finanzas_runtime;

CREATE TABLE finanzas.financial_document(
 profile_id uuid PRIMARY KEY REFERENCES finanzas.profile(id) ON DELETE RESTRICT,
 revision bigint NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),
 document jsonb NOT NULL CHECK(jsonb_typeof(document)='object' AND octet_length(document::text)<=10485760),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE finanzas.financial_document ENABLE ROW LEVEL SECURITY;
ALTER TABLE finanzas.financial_document FORCE ROW LEVEL SECURITY;
CREATE POLICY maintenance ON finanzas.financial_document TO finanzas_migrator USING(true) WITH CHECK(true);
CREATE POLICY owner_document ON finanzas.financial_document TO finanzas_runtime
 USING(EXISTS(SELECT 1 FROM finanzas.profile p JOIN finanzas.profile_owner o ON o.profile_id=p.id
 WHERE p.id=financial_document.profile_id AND p.status='active' AND o.user_id=finanzas.current_actor()))
 WITH CHECK(EXISTS(SELECT 1 FROM finanzas.profile p JOIN finanzas.profile_owner o ON o.profile_id=p.id
 WHERE p.id=financial_document.profile_id AND p.status='active' AND o.user_id=finanzas.current_actor()));
REVOKE ALL ON finanzas.financial_document FROM PUBLIC;
GRANT SELECT,INSERT ON finanzas.financial_document TO finanzas_runtime;
GRANT UPDATE(document,revision,updated_at) ON finanzas.financial_document TO finanzas_runtime;
CREATE TRIGGER financial_document_revision BEFORE UPDATE ON finanzas.financial_document
 FOR EACH ROW EXECUTE FUNCTION finanzas.check_profile_revision();
