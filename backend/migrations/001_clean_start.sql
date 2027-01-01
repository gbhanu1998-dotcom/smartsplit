-- Clean start. The first version's tables are moved aside into the schema old_v1, not deleted: drop that schema once nobody needs them.
-- Money is a whole number of paise/cents. Times are timestamptz; days are dates.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['activity','codes','comments','expenses','friendships','groups','mail_log','members','payers','receipts','recurring','sessions','settlements','shares','users'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      CREATE SCHEMA IF NOT EXISTS old_v1;
      EXECUTE format('ALTER TABLE public.%I SET SCHEMA old_v1', t);
    END IF;
  END LOOP;
END $$;

CREATE TABLE users(
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  email text UNIQUE CHECK (email = lower(email)),
  phone text CHECK (phone ~ '^\d{10}$'),
  google_sub text UNIQUE,
  currency char(3) NOT NULL DEFAULT 'INR',
  muted text[] NOT NULL DEFAULT '{}', -- kinds of notification this person turned off
  joined_at timestamptz,
  deleted_at timestamptz,
  CHECK (email IS NOT NULL OR deleted_at IS NOT NULL)); -- a deleted account keeps its row, so past expenses still add up
CREATE INDEX ON users(phone) WHERE phone IS NOT NULL;

-- one row per signed-in phone, so logging out also stops its notifications
CREATE TABLE sessions(
  token_hash text PRIMARY KEY,
  user_id int NOT NULL REFERENCES users ON DELETE CASCADE,
  push_token text UNIQUE,
  expires_at timestamptz NOT NULL);
CREATE INDEX ON sessions(user_id);

-- one row per email sent: the newest unused one is the live code, and counting rows gives the limits
CREATE TABLE login_codes(
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email text NOT NULL, network text NOT NULL, code_hash text NOT NULL,
  tries int NOT NULL DEFAULT 0,
  sent_at timestamptz NOT NULL DEFAULT now(),
  used_at timestamptz);
CREATE INDEX ON login_codes(email, sent_at DESC);
CREATE INDEX ON login_codes(network, sent_at DESC);

CREATE TABLE friends(
  user_id int NOT NULL REFERENCES users, friend_id int NOT NULL REFERENCES users,
  PRIMARY KEY (user_id, friend_id), CHECK (user_id <> friend_id));

CREATE TABLE groups(
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  kind text NOT NULL CHECK (kind IN ('trip','home','couple','other')),
  currency char(3) NOT NULL DEFAULT 'INR',
  invite text NOT NULL UNIQUE,
  simplify boolean NOT NULL DEFAULT true,
  usual_split text NOT NULL DEFAULT 'equal' CHECK (usual_split IN ('equal','percent','shares')),
  created_by int NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz);

CREATE TABLE members(
  group_id int NOT NULL REFERENCES groups, user_id int NOT NULL REFERENCES users,
  weight numeric CHECK (weight >= 0), -- this person's part when the usual split is percent or shares
  left_at timestamptz,
  PRIMARY KEY (group_id, user_id));
CREATE INDEX ON members(user_id) WHERE left_at IS NULL;

CREATE TABLE expenses(
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id int REFERENCES groups, -- empty: between friends, no group
  description text NOT NULL CHECK (length(description) BETWEEN 1 AND 120),
  category text NOT NULL DEFAULT 'general' CHECK (category IN ('general','food','groceries','rent','utilities','travel','transport','fun','shopping','health','gifts')),
  amount bigint NOT NULL CHECK (amount BETWEEN 1 AND 1000000000000),
  currency char(3) NOT NULL,
  spent_on date NOT NULL,
  split text NOT NULL CHECK (split IN ('equal','exact','percent','shares','items')),
  items jsonb CHECK ((items IS NOT NULL) = (split = 'items')), -- read and written whole, never searched
  version int NOT NULL DEFAULT 1, -- an edit must name the version it started from
  repeat_every text CHECK (repeat_every IN ('weekly','monthly','yearly')),
  repeat_next date, repeat_day int CHECK (repeat_day BETWEEN 1 AND 31), -- 31 keeps a month-end repeat at month end
  share_token text UNIQUE, -- empty until someone shares it; cleared to stop the link
  request_id uuid NOT NULL,
  created_by int NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  UNIQUE (created_by, request_id),
  CHECK (num_nulls(repeat_every, repeat_next, repeat_day) IN (0, 3)));
CREATE INDEX ON expenses(group_id, spent_on DESC, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX ON expenses(repeat_next) WHERE repeat_next IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE expense_people(
  expense_id int NOT NULL REFERENCES expenses ON DELETE CASCADE, user_id int NOT NULL REFERENCES users,
  paid bigint NOT NULL DEFAULT 0 CHECK (paid >= 0),
  share bigint NOT NULL DEFAULT 0 CHECK (share >= 0),
  typed numeric, -- the percent or shares the person typed, to show again when editing
  PRIMARY KEY (expense_id, user_id));
CREATE INDEX ON expense_people(user_id, expense_id);

CREATE TABLE photos(
  expense_id int PRIMARY KEY REFERENCES expenses ON DELETE CASCADE,
  image bytea NOT NULL CHECK (octet_length(image) <= 400000),
  added_by int NOT NULL REFERENCES users);

CREATE TABLE notes(
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  expense_id int NOT NULL REFERENCES expenses ON DELETE CASCADE,
  user_id int NOT NULL REFERENCES users,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 500),
  request_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, request_id));
CREATE INDEX ON notes(expense_id);

CREATE TABLE payments(
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id int REFERENCES groups,
  from_user int NOT NULL REFERENCES users, to_user int NOT NULL REFERENCES users,
  amount bigint NOT NULL CHECK (amount BETWEEN 1 AND 1000000000000),
  currency char(3) NOT NULL,
  method text NOT NULL CHECK (method IN ('upi','cash','bank','other')),
  paid_on date NOT NULL,
  status text NOT NULL CHECK (status IN ('waiting','confirmed','refused')),
  request_id uuid NOT NULL,
  created_by int NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz,
  deleted_at timestamptz,
  UNIQUE (created_by, request_id), CHECK (from_user <> to_user));
CREATE INDEX ON payments(group_id, paid_on DESC);
CREATE INDEX ON payments(to_user) WHERE status = 'waiting' AND deleted_at IS NULL;

-- who owes whom because of each live expense or payment; deleting or refusing removes the rows.
-- every balance on every screen is a sum over this one table
CREATE TABLE debts(
  expense_id int REFERENCES expenses ON DELETE CASCADE, payment_id int REFERENCES payments ON DELETE CASCADE,
  group_id int REFERENCES groups,
  debtor int NOT NULL REFERENCES users, creditor int NOT NULL REFERENCES users,
  amount bigint NOT NULL CHECK (amount > 0), currency char(3) NOT NULL,
  CHECK (num_nonnulls(expense_id, payment_id) = 1), CHECK (debtor <> creditor));
CREATE INDEX ON debts(group_id) INCLUDE (debtor, creditor, amount, currency);
CREATE INDEX ON debts(debtor) WHERE group_id IS NULL;
CREATE INDEX ON debts(creditor) WHERE group_id IS NULL;
CREATE INDEX ON debts(expense_id);
CREATE INDEX ON debts(payment_id);

-- what happened: feeds Activity, "See changes" and notifications. Holds ids and amounts, never names
CREATE TABLE events(
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL,
  actor int NOT NULL REFERENCES users,
  group_id int REFERENCES groups, expense_id int REFERENCES expenses, payment_id int REFERENCES payments,
  data jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON events(expense_id);
CREATE TABLE event_people(
  user_id int NOT NULL REFERENCES users, event_id bigint NOT NULL REFERENCES events ON DELETE CASCADE,
  net bigint, -- what this person lent (+) or borrowed (-) at that moment
  PRIMARY KEY (user_id, event_id));

-- the database itself refuses an expense whose parts do not add up
CREATE FUNCTION expense_adds_up() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE e int := CASE TG_TABLE_NAME WHEN 'expenses' THEN (to_jsonb(NEW)->>'id')::int ELSE (to_jsonb(COALESCE(NEW, OLD))->>'expense_id')::int END;
BEGIN
  IF EXISTS (SELECT 1 FROM expenses x LEFT JOIN expense_people p ON p.expense_id = x.id WHERE x.id = e
    GROUP BY x.id HAVING sum(p.paid) IS DISTINCT FROM x.amount OR sum(p.share) IS DISTINCT FROM x.amount) THEN
    RAISE EXCEPTION 'expense % does not add up', e USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER adds_up AFTER INSERT OR UPDATE OF amount ON expenses DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION expense_adds_up();
CREATE CONSTRAINT TRIGGER adds_up AFTER INSERT OR UPDATE OR DELETE ON expense_people DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION expense_adds_up();
