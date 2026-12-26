-- FirstGear Driving School — Full Database Wipe Script
-- WARNING: Deletes ALL data across all 7 isolated microservice schemas!
DROP SCHEMA IF EXISTS notifications CASCADE;
DROP SCHEMA IF EXISTS audit CASCADE;
DROP SCHEMA IF EXISTS fleet CASCADE;
DROP SCHEMA IF EXISTS billing CASCADE;
DROP SCHEMA IF EXISTS scheduling CASCADE;
DROP SCHEMA IF EXISTS onboarding CASCADE;
DROP SCHEMA IF EXISTS auth CASCADE;

CREATE SCHEMA auth;
CREATE SCHEMA onboarding;
CREATE SCHEMA scheduling;
CREATE SCHEMA billing;
CREATE SCHEMA fleet;
CREATE SCHEMA audit;
CREATE SCHEMA notifications;
