-- =====================================================================
-- CSE 412 Midterm - Part 1: ER-to-Relational (DDL)
-- LLM-Powered Manufacturing Equipment Analysis System
--
-- One table per ER entity. The M:N relationship between Machine and
-- ProductionJob is resolved by the associative table job_machine.
-- Re-running this file drops and recreates every table.
-- =====================================================================

DROP TABLE IF EXISTS job_machine        CASCADE;
DROP TABLE IF EXISTS production_job     CASCADE;
DROP TABLE IF EXISTS utilization_record CASCADE;
DROP TABLE IF EXISTS machine_event      CASCADE;
DROP TABLE IF EXISTS machine            CASCADE;
DROP TABLE IF EXISTS production_line    CASCADE;

-- ProductionLine (strong entity)
CREATE TABLE production_line (
    line_id     SERIAL       PRIMARY KEY,
    line_name   VARCHAR(100) NOT NULL UNIQUE,
    location    VARCHAR(100) NOT NULL
);

-- Machine (strong entity). ProductionLine 1:N Machine -> FK line_id.
-- status holds the machine's current operational state.
CREATE TABLE machine (
    machine_id    SERIAL       PRIMARY KEY,
    machine_name  VARCHAR(100) NOT NULL UNIQUE,
    machine_type  VARCHAR(50)  NOT NULL,
    status        VARCHAR(20)  NOT NULL DEFAULT 'idle'
                  CHECK (status IN ('running', 'idle', 'stopped', 'maintenance')),
    line_id       INTEGER      NOT NULL
                  REFERENCES production_line (line_id)
                  ON UPDATE CASCADE ON DELETE RESTRICT
);

-- MachineEvent. Machine 1:N MachineEvent -> FK machine_id.
-- end_time is NULL while the event is still in progress.
CREATE TABLE machine_event (
    event_id    SERIAL      PRIMARY KEY,
    machine_id  INTEGER     NOT NULL
                REFERENCES machine (machine_id)
                ON UPDATE CASCADE ON DELETE CASCADE,
    event_type  VARCHAR(20) NOT NULL
                CHECK (event_type IN ('running', 'idle', 'stopped', 'maintenance')),
    start_time  TIMESTAMP   NOT NULL,
    end_time    TIMESTAMP,
    CHECK (end_time IS NULL OR end_time >= start_time)
);

-- UtilizationRecord. Machine 1:N UtilizationRecord -> FK machine_id.
-- Each row summarizes one 4-hour window starting at record_time
-- (the ER attribute "timestamp"; renamed to avoid the type keyword).
-- utilization_rate is the percent of the window spent running;
-- workload is the number of wafers processed in the window.
CREATE TABLE utilization_record (
    record_id         SERIAL       PRIMARY KEY,
    machine_id        INTEGER      NOT NULL
                      REFERENCES machine (machine_id)
                      ON UPDATE CASCADE ON DELETE CASCADE,
    record_time       TIMESTAMP    NOT NULL,
    utilization_rate  NUMERIC(5,2) NOT NULL
                      CHECK (utilization_rate BETWEEN 0 AND 100),
    workload          INTEGER      NOT NULL CHECK (workload >= 0),
    UNIQUE (machine_id, record_time)
);

-- ProductionJob (strong entity). A job is one wafer lot.
-- end_time is NULL until the job finishes.
CREATE TABLE production_job (
    job_id        SERIAL       PRIMARY KEY,
    product_name  VARCHAR(100) NOT NULL,
    start_time    TIMESTAMP    NOT NULL,
    end_time      TIMESTAMP,
    quantity      INTEGER      NOT NULL CHECK (quantity > 0),
    status        VARCHAR(20)  NOT NULL
                  CHECK (status IN ('scheduled', 'in_progress', 'completed', 'cancelled')),
    CHECK (end_time IS NULL OR end_time >= start_time)
);

-- JobMachine (associative entity) resolving Machine M:N ProductionJob.
-- Composite PK (job_id, machine_id); each part is also an FK.
-- sequence_number is the step order of the machine within the job.
CREATE TABLE job_machine (
    job_id           INTEGER  NOT NULL
                     REFERENCES production_job (job_id)
                     ON UPDATE CASCADE ON DELETE CASCADE,
    machine_id       INTEGER  NOT NULL
                     REFERENCES machine (machine_id)
                     ON UPDATE CASCADE ON DELETE RESTRICT,
    processing_time  INTERVAL NOT NULL CHECK (processing_time > INTERVAL '0'),
    sequence_number  SMALLINT NOT NULL CHECK (sequence_number > 0),
    PRIMARY KEY (job_id, machine_id),
    UNIQUE (job_id, sequence_number)
);

-- Indexes for the time-range and per-machine lookups the agent will run.
CREATE INDEX idx_machine_line          ON machine (line_id);
CREATE INDEX idx_event_machine_start   ON machine_event (machine_id, start_time);
CREATE INDEX idx_util_time             ON utilization_record (record_time);
CREATE INDEX idx_job_machine_machine   ON job_machine (machine_id);
