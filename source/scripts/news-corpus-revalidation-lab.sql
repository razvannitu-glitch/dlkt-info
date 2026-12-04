-- Session-only PGlite experiment. This file is not a migration or a public RPC.
-- Materialize the session namespace before installing the transient function.
CREATE TEMP TABLE news_revalidation_session (initialized boolean) ON COMMIT DROP;

-- All reads in this STABLE function use the caller's statement snapshot.
CREATE FUNCTION pg_temp.revalidate_news_corpus(
  p_epoch bigint,
  p_revision bigint,
  p_digest text
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  response jsonb;
BEGIN
  PERFORM dlkt_info_private.require_public_refresh_writer();

  IF num_nonnulls(p_epoch, p_revision, p_digest) NOT IN (0, 3)
    OR p_epoch NOT BETWEEN 1 AND 9007199254740991
    OR p_revision NOT BETWEEN 1 AND 9007199254740991
    OR p_digest !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'NEWS_CORPUS_VALIDATOR_INVALID';
  END IF;

  -- Read only identity and envelope columns on an unchanged edition.
  -- On a miss reuse the audited full read, pinned to the selected fence.
  SELECT CASE
    WHEN e.fence = p_epoch AND e.revision = p_revision AND e.digest = p_digest THEN
      jsonb_build_object(
        'version', 'dlkt-news-unchanged-lab-1', 'epoch', e.fence::text,
        'revision', e.revision, 'digest', e.digest,
        'generatedAt', to_char(e.generated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'publishedAt', to_char(e.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'expiresAt', to_char(e.expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      )
    ELSE public.dlkt_info_read_news_corpus(e.fence)
  END INTO response
  FROM dlkt_info_private.news_corpus_epochs AS e
  WHERE e.revision IS NOT NULL AND e.expires_at > statement_timestamp()
  ORDER BY e.revision DESC
  LIMIT 1;

  RETURN response;
END
$$;

REVOKE ALL ON FUNCTION pg_temp.revalidate_news_corpus(bigint, bigint, text) FROM PUBLIC;
-- GRANT takes the actual namespace name, rather than the pg_temp lookup alias.
DO $grant_access$ BEGIN
  EXECUTE format('GRANT USAGE ON SCHEMA %I TO anon',
    (SELECT nspname FROM pg_namespace WHERE oid = pg_my_temp_schema()));
END $grant_access$;
GRANT EXECUTE ON FUNCTION pg_temp.revalidate_news_corpus(bigint, bigint, text) TO anon;
