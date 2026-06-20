# Profiles Address Fields Design

## Scope

This spec covers the next profile schema cleanup:

- add `profiles.address_line_1` and `profiles.address_line_2`,
- move the profile UI to the split address fields,
- backfill the new fields from the existing `profiles.address` data,
- keep the legacy `profiles.address` column in place for now.

Out of scope:

- removing `profiles.address`,
- changing billing address fields,
- changing account status enum work,
- any unrelated profile or settings refactors.

## Decision

Use a non-destructive migration:

- add the two new columns with empty-string defaults,
- backfill `address_line_1` from `address` for existing rows,
- leave `address` untouched so old data remains available,
- update the profile page to edit `address_line_1` and `address_line_2` instead of `address`.

This is the safest choice because the current app already stores and reads `address`, and there are no other known runtime consumers that need a breaking schema removal right now.

## Design

### Database

Add a migration that:

- creates `profiles.address_line_1 text default ''`,
- creates `profiles.address_line_2 text default ''`,
- backfills `address_line_1 = address` where `address_line_1` is empty and `address` is present,
- leaves the old `address` column in place.

The migration should not add triggers or rewrite existing `address` values after the backfill. The goal is to introduce the new shape without risking data loss.

### Frontend

Update the profile page so the contact section uses:

- `address_line_1` as the main street address field,
- `address_line_2` as the optional second line.

The form state, reset logic, and submit payload should use the new fields. The old single `address` field should no longer appear in the UI.

### Hooks and Types

Update the local profile type and Supabase generated types to include the new columns. `updateProfile()` should accept the new address fields automatically through the profile form flow.

### Tests

Add or update tests to cover:

- rendering the split address inputs,
- saving both fields through the profile form,
- backfill expectations for existing `address` data if the test suite covers migration behavior.

## Risks

- Old records will contain data in both `address` and `address_line_1` until a later cleanup migration removes the legacy column.
- Any untouched code path that still writes to `address` will not automatically populate the new fields.
- If the new UI accidentally omits the backfilled value on first load, users could see an empty address field even though legacy data exists.

## Success Criteria

- `profiles.address_line_1` and `profiles.address_line_2` exist in the schema.
- Existing profile addresses are preserved through backfill.
- The profile page edits split address lines instead of the legacy single field.
- TypeScript, test, and build checks pass after implementation.
