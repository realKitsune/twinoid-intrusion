-- Schéma PostgreSQL du portage Intrusion (Twinoid).
-- Idempotent : peut être rejoué, et appliqué dans la même base que les autres jeux
-- (users et mt_sessions sont communs aux trois portages).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f schema.sql

SET client_min_messages = warning;

-- users
CREATE SEQUENCE IF NOT EXISTS users_uid_seq START WITH 1 INCREMENT BY 1;
CREATE TABLE IF NOT EXISTS users (
    uid integer NOT NULL,
    login character varying NOT NULL,
    email character varying,
    hashed_secret character varying,
    disabled boolean DEFAULT false,
    created_at timestamp without time zone DEFAULT now(),
    tokens integer DEFAULT 400 NOT NULL,
    avatar text,
    lang text,
    rights jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT users_pkey PRIMARY KEY (uid),
    CONSTRAINT users_login_key UNIQUE (login),
    CONSTRAINT users_tokens_nonneg CHECK ((tokens >= 0))
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_key ON users USING btree (lower((email)::text));
CREATE UNIQUE INDEX IF NOT EXISTS users_login_lower_key ON users USING btree (lower((login)::text));

-- mt_sessions
CREATE TABLE IF NOT EXISTS mt_sessions (
    token text NOT NULL,
    uid integer NOT NULL,
    expires timestamp with time zone DEFAULT (now() + '30 days'::interval) NOT NULL,
    CONSTRAINT mt_sessions_pkey PRIMARY KEY (token)
);

-- mt_intrusion_anomalies
CREATE SEQUENCE IF NOT EXISTS mt_intrusion_anomalies_id_seq START WITH 1 INCREMENT BY 1;
CREATE TABLE IF NOT EXISTS mt_intrusion_anomalies (
    id integer DEFAULT nextval('mt_intrusion_anomalies_id_seq'::regclass) NOT NULL,
    uid integer NOT NULL,
    mission integer,
    seen timestamp with time zone DEFAULT now() NOT NULL,
    reasons text NOT NULL,
    report jsonb,
    CONSTRAINT mt_intrusion_anomalies_pkey PRIMARY KEY (id)
);
ALTER SEQUENCE mt_intrusion_anomalies_id_seq OWNED BY mt_intrusion_anomalies.id;

-- mt_intrusion_chipsets
CREATE SEQUENCE IF NOT EXISTS mt_intrusion_chipsets_id_seq START WITH 1 INCREMENT BY 1;
CREATE TABLE IF NOT EXISTS mt_intrusion_chipsets (
    id integer DEFAULT nextval('mt_intrusion_chipsets_id_seq'::regclass) NOT NULL,
    uid integer NOT NULL,
    chip text NOT NULL,
    bought timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT mt_intrusion_chipsets_pkey PRIMARY KEY (id)
);
ALTER SEQUENCE mt_intrusion_chipsets_id_seq OWNED BY mt_intrusion_chipsets.id;
CREATE UNIQUE INDEX IF NOT EXISTS mt_intrusion_chipsets_uid_chip ON mt_intrusion_chipsets USING btree (uid, chip);

-- mt_intrusion_daily_bonus
CREATE TABLE IF NOT EXISTS mt_intrusion_daily_bonus (
    day date NOT NULL,
    uid integer NOT NULL,
    amount integer NOT NULL,
    claimed timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT mt_intrusion_daily_bonus_pkey PRIMARY KEY (day, uid)
);

-- mt_intrusion_daily_box
CREATE TABLE IF NOT EXISTS mt_intrusion_daily_box (
    day date NOT NULL,
    uid integer NOT NULL,
    kind text NOT NULL,
    amount integer NOT NULL,
    claimed timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT mt_intrusion_daily_box_pkey PRIMARY KEY (day, uid)
);

-- mt_intrusion_decks
CREATE SEQUENCE IF NOT EXISTS mt_intrusion_decks_id_seq START WITH 1 INCREMENT BY 1;
CREATE TABLE IF NOT EXISTS mt_intrusion_decks (
    id integer DEFAULT nextval('mt_intrusion_decks_id_seq'::regclass) NOT NULL,
    uid integer NOT NULL,
    name text NOT NULL,
    content jsonb DEFAULT '[]'::jsonb NOT NULL,
    size integer DEFAULT 6 NOT NULL,
    favorite boolean DEFAULT false NOT NULL,
    CONSTRAINT mt_intrusion_decks_pkey PRIMARY KEY (id)
);
ALTER SEQUENCE mt_intrusion_decks_id_seq OWNED BY mt_intrusion_decks.id;

-- mt_intrusion_files
CREATE SEQUENCE IF NOT EXISTS mt_intrusion_files_id_seq START WITH 1 INCREMENT BY 1;
CREATE TABLE IF NOT EXISTS mt_intrusion_files (
    id integer DEFAULT nextval('mt_intrusion_files_id_seq'::regclass) NOT NULL,
    uid integer NOT NULL,
    name text NOT NULL,
    content text DEFAULT ''::text NOT NULL,
    embed text,
    created timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT mt_intrusion_files_pkey PRIMARY KEY (id)
);
ALTER SEQUENCE mt_intrusion_files_id_seq OWNED BY mt_intrusion_files.id;
CREATE INDEX IF NOT EXISTS mt_intrusion_files_uid ON mt_intrusion_files USING btree (uid);

-- mt_intrusion_media
CREATE TABLE IF NOT EXISTS mt_intrusion_media (
    kind text NOT NULL,
    q text NOT NULL,
    payload jsonb NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT mt_intrusion_media_pkey PRIMARY KEY (kind, q)
);

-- mt_intrusion_missions
CREATE SEQUENCE IF NOT EXISTS mt_intrusion_missions_id_seq START WITH 1 INCREMENT BY 1;
CREATE TABLE IF NOT EXISTS mt_intrusion_missions (
    id integer DEFAULT nextval('mt_intrusion_missions_id_seq'::regclass) NOT NULL,
    uid integer NOT NULL,
    seed bigint NOT NULL,
    gl integer NOT NULL,
    mtype text DEFAULT ''::text NOT NULL,
    prime integer DEFAULT 0 NOT NULL,
    bonus integer DEFAULT 0 NOT NULL,
    cards jsonb DEFAULT '[]'::jsonb NOT NULL,
    tries integer DEFAULT 0 NOT NULL,
    success boolean,
    kills integer DEFAULT 0 NOT NULL,
    rt integer DEFAULT 0 NOT NULL,
    earned integer DEFAULT 0 NOT NULL,
    valuables jsonb DEFAULT '[]'::jsonb NOT NULL,
    goals jsonb DEFAULT '[]'::jsonb NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    finished timestamp with time zone,
    started timestamp with time zone,
    tokens integer DEFAULT 0 NOT NULL,
    CONSTRAINT mt_intrusion_missions_pkey PRIMARY KEY (id)
);
ALTER SEQUENCE mt_intrusion_missions_id_seq OWNED BY mt_intrusion_missions.id;
CREATE INDEX IF NOT EXISTS mt_intrusion_missions_uid ON mt_intrusion_missions USING btree (uid);

-- mt_intrusion_players
CREATE TABLE IF NOT EXISTS mt_intrusion_players (
    uid integer NOT NULL,
    xp integer DEFAULT 0 NOT NULL,
    money integer DEFAULT 0 NOT NULL,
    chip text DEFAULT ''::text NOT NULL,
    bios integer DEFAULT 0 NOT NULL,
    missions_done integer DEFAULT 0 NOT NULL,
    missions_failed integer DEFAULT 0 NOT NULL,
    kills integer DEFAULT 0 NOT NULL,
    sfx boolean DEFAULT true NOT NULL,
    ambiant boolean DEFAULT true NOT NULL,
    beat boolean DEFAULT true NOT NULL,
    low boolean DEFAULT false NOT NULL,
    leet boolean DEFAULT false NOT NULL,
    adult boolean DEFAULT false NOT NULL,
    cfg text DEFAULT ''::text NOT NULL,
    created timestamp with time zone DEFAULT now() NOT NULL,
    offers_gen integer DEFAULT 0 NOT NULL,
    pts_missions integer DEFAULT 0 NOT NULL,
    pts_kills integer DEFAULT 0 NOT NULL,
    pts_packs integer DEFAULT 0 NOT NULL,
    score integer DEFAULT 0 NOT NULL,
    sys_crashed integer DEFAULT 0 NOT NULL,
    sys_corrupted integer DEFAULT 0 NOT NULL,
    pts_crashed integer DEFAULT 0 NOT NULL,
    pts_corrupted integer DEFAULT 0 NOT NULL,
    CONSTRAINT mt_intrusion_players_pkey PRIMARY KEY (uid),
    CONSTRAINT mt_intrusion_players_money_nonneg CHECK ((money >= 0))
);

-- mt_intrusion_sessions
CREATE TABLE IF NOT EXISTS mt_intrusion_sessions (
    token text NOT NULL,
    uid integer NOT NULL,
    expires timestamp with time zone DEFAULT (now() + '30 days'::interval) NOT NULL,
    CONSTRAINT mt_intrusion_sessions_pkey PRIMARY KEY (token)
);

-- mt_intrusion_settings
CREATE TABLE IF NOT EXISTS mt_intrusion_settings (
    id integer NOT NULL,
    data jsonb NOT NULL,
    CONSTRAINT mt_intrusion_settings_pkey PRIMARY KEY (id)
);

-- mt_intrusion_viruses
CREATE SEQUENCE IF NOT EXISTS mt_intrusion_viruses_id_seq START WITH 1 INCREMENT BY 1;
CREATE TABLE IF NOT EXISTS mt_intrusion_viruses (
    id integer DEFAULT nextval('mt_intrusion_viruses_id_seq'::regclass) NOT NULL,
    uid integer NOT NULL,
    virus text NOT NULL,
    bought timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT mt_intrusion_viruses_pkey PRIMARY KEY (id)
);
ALTER SEQUENCE mt_intrusion_viruses_id_seq OWNED BY mt_intrusion_viruses.id;
CREATE INDEX IF NOT EXISTS mt_intrusion_viruses_uid ON mt_intrusion_viruses USING btree (uid);
CREATE UNIQUE INDEX IF NOT EXISTS mt_intrusion_viruses_uid_virus ON mt_intrusion_viruses USING btree (uid, virus);

