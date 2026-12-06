CREATE TABLE institutions (
    id VARCHAR(191) PRIMARY KEY NOT NULL,
    category VARCHAR(32) NOT NULL,
    data_mode VARCHAR(16) NOT NULL,
    name TEXT NOT NULL,
    region VARCHAR(191),
    city TEXT,
    attached_to TEXT,
    website_university TEXT,
    website_lyceum TEXT,
    payload TEXT NOT NULL,
    sort INTEGER NOT NULL
);

CREATE TABLE programs (
    id VARCHAR(255) PRIMARY KEY NOT NULL,
    institution_id VARCHAR(191) NOT NULL,
    code VARCHAR(64) NOT NULL,
    name TEXT NOT NULL,
    admission_cycle VARCHAR(9) NOT NULL,
    quota_total INTEGER,
    payload TEXT NOT NULL,
    FOREIGN KEY (institution_id) REFERENCES institutions(id)
);

CREATE TABLE catalog_meta (
    `key` VARCHAR(64) PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
);

CREATE INDEX institutions_category_region ON institutions(category, region);
CREATE INDEX programs_institution_id ON programs(institution_id);
