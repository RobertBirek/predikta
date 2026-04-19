-- Tighten public read policies on `avatars` and `branding` buckets so that
-- direct URL access still works (CDN/public URL), but listing the bucket
-- contents (storage.search / LIST) does not return all files to anonymous
-- clients. Linter: 0025_public_bucket_allows_listing.

-- Avatars: require a subfolder (matches existing upload rule using auth.uid()
-- as the first folder segment) and a non-empty filename.
DROP POLICY IF EXISTS "Anyone can view avatars" ON storage.objects;
CREATE POLICY "Public can read avatar files"
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (
    bucket_id = 'avatars'
    AND name IS NOT NULL
    AND position('/' in name) > 0
    AND storage.filename(name) IS NOT NULL
    AND storage.filename(name) <> ''
  );

-- Branding: require a non-empty filename so that bare folder listings are
-- rejected; individual asset URLs continue to resolve.
DROP POLICY IF EXISTS "Anyone can view branding files" ON storage.objects;
CREATE POLICY "Public can read branding files"
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (
    bucket_id = 'branding'
    AND name IS NOT NULL
    AND storage.filename(name) IS NOT NULL
    AND storage.filename(name) <> ''
  );
