-- A request authenticated just before guest sign-in may reach its write transaction
-- after the merge. Keep a server-only redirect so that write retains its owner.
ALTER TABLE profiles ADD COLUMN merged_into_profile_id uuid REFERENCES profiles(id);
ALTER TABLE profiles ADD CONSTRAINT profiles_not_self_merged CHECK (merged_into_profile_id IS DISTINCT FROM id);
