-- Ustad App: drop every object the app owns in schema public.
-- Leaves extensions (pgcrypto, pg_session_jwt) and neon_auth untouched.
-- Run this, then schema.sql, for a fresh start. ALL APP DATA IS LOST.

drop view if exists bookings_view cascade;

drop table if exists owner_ratings   cascade;
drop table if exists push_tokens     cascade;
drop table if exists reports         cascade;
drop table if exists app_settings    cascade;
drop table if exists ratings         cascade;
drop table if exists bookings        cascade;
drop table if exists saved_addresses cascade;
drop table if exists labour_slots    cascade;
drop table if exists labour_profiles cascade;
drop table if exists skill_rates     cascade;
drop table if exists admin_grants    cascade;
drop table if exists profiles        cascade;

-- RPCs
drop function if exists ensure_profile           cascade;
drop function if exists set_my_role              cascade;  -- v2 only
drop function if exists my_workspaces            cascade;
drop function if exists set_my_radius            cascade;
drop function if exists register_labour          cascade;
drop function if exists set_my_slots             cascade;
drop function if exists set_online               cascade;
drop function if exists create_booking           cascade;
drop function if exists retry_booking            cascade;
drop function if exists labour_respond           cascade;
drop function if exists start_job                cascade;
drop function if exists complete_booking         cascade;
drop function if exists cancel_booking           cascade;
drop function if exists rate_booking             cascade;
drop function if exists my_jobs_summary          cascade;
drop function if exists admin_set_labour_status  cascade;
drop function if exists admin_set_rate           cascade;
drop function if exists expire_stale_assignments cascade;
drop function if exists upsert_address           cascade;
drop function if exists delete_address           cascade;
drop function if exists set_max_travel           cascade;
drop function if exists regen_otp                cascade;
drop function if exists labour_cancel            cascade;
drop function if exists report_no_show           cascade;
drop function if exists rate_owner               cascade;
drop function if exists report_issue             cascade;
drop function if exists save_push_token          cascade;
drop function if exists push_targets             cascade;
drop function if exists admin_set_flag           cascade;
drop function if exists admin_set_setting        cascade;

-- helpers
drop function if exists booking_extras cascade;
drop function if exists assign_booking cascade;
drop function if exists new_otp        cascade;
drop function if exists shift_range    cascade;
drop function if exists haversine_km   cascade;
drop function if exists is_admin       cascade;
drop function if exists current_uid    cascade;
