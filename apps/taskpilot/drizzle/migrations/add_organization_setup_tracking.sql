-- Add setup progress tracking columns to organizations table
ALTER TABLE organizations
ADD COLUMN IF NOT EXISTS setup_complete BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS onboarding_step TEXT,
ADD COLUMN IF NOT EXISTS setup_completed_at TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS has_invited_members BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS has_created_branches BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS has_completed_profile BOOLEAN DEFAULT FALSE;

-- Add comment for documentation
COMMENT ON COLUMN organizations.setup_complete IS 'Whether the organization setup wizard has been completed';
COMMENT ON COLUMN organizations.onboarding_step IS 'Current step in onboarding: welcome, team, structure, profile, complete, or null';
COMMENT ON COLUMN organizations.setup_completed_at IS 'Timestamp when setup was marked as complete';
COMMENT ON COLUMN organizations.has_invited_members IS 'Whether at least one team member has been invited';
COMMENT ON COLUMN organizations.has_created_branches IS 'Whether at least one branch/department has been created';
COMMENT ON COLUMN organizations.has_completed_profile IS 'Whether the company profile has been filled out';

