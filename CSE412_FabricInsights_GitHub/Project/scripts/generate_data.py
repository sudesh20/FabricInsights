"""Generate synthetic semiconductor-fab data as SQL INSERT statements.

Writes Project/sql/02_data.sql. Output is deterministic (fixed seed), so
re-running produces the same file. The simulated window is the 30 days
ending at REF_NOW; the example queries treat REF_NOW as "now".

Usage:  python3 Project/scripts/generate_data.py
"""

import os
import random
from datetime import datetime, timedelta

SEED = 412
REF_NOW = datetime(2026, 10, 24, 0, 0)
START = REF_NOW - timedelta(days=30)
UTIL_WINDOW = timedelta(hours=4)
ROWS_PER_INSERT = 250

OUT_PATH = os.path.join(os.path.dirname(__file__), "..", "sql", "02_data.sql")

LINES = [
    ("Line A - Front End", "Building 1, Bay 1"),
    ("Line B - Front End", "Building 1, Bay 2"),
    ("Line C - Back End", "Building 2, Bay 1"),
    ("Line D - Pilot", "Building 3, Bay 1"),
]

# Process route order. Values: (name prefix, wafers per running hour,
# per-step processing minutes for a 25-wafer lot).
MACHINE_TYPES = [
    ("Deposition", "DEP", 6, (150, 240)),
    ("Lithography", "LITH", 4, (240, 420)),
    ("Etch", "ETCH", 7, (120, 210)),
    ("Ion Implant", "IMP", 8, (90, 150)),
    ("CMP", "CMP", 6, (120, 200)),
    ("Metrology", "METRO", 12, (45, 90)),
]

# Relative weights for the next machine state, by profile.
STATE_WEIGHTS = {
    "normal":     {"running": 60, "idle": 30, "stopped": 7, "maintenance": 3},
    "bottleneck": {"running": 80, "idle": 12, "stopped": 5, "maintenance": 3},
    "unreliable": {"running": 45, "idle": 20, "stopped": 30, "maintenance": 5},
    "underused":  {"running": 35, "idle": 55, "stopped": 7, "maintenance": 3},
}

# Per-profile multipliers on how long each state lasts.
DURATION_SCALE = {
    "normal":     {},
    "bottleneck": {"running": 1.6, "idle": 0.4},
    "unreliable": {"running": 0.6, "stopped": 2.5},
    "underused":  {"running": 0.6, "idle": 3.0},
}

PRODUCTS = [
    ("7nm Logic Wafer Lot", 30),
    ("10nm CPU Wafer Lot", 30),
    ("SoC Wafer Lot", 20),
    ("DRAM Test Lot", 10),
    ("Pilot Process Lot", 10),
]


def sql_str(value):
    if value is None:
        return "NULL"
    if isinstance(value, datetime):
        return "'" + value.strftime("%Y-%m-%d %H:%M:%S") + "'"
    if isinstance(value, timedelta):
        return "'" + str(int(value.total_seconds() // 60)) + " minutes'"
    if isinstance(value, str):
        return "'" + value.replace("'", "''") + "'"
    return str(value)


def write_inserts(out, table, columns, rows):
    out.write("\n-- %s: %d rows\n" % (table, len(rows)))
    for i in range(0, len(rows), ROWS_PER_INSERT):
        chunk = rows[i:i + ROWS_PER_INSERT]
        out.write("INSERT INTO %s (%s) VALUES\n" % (table, ", ".join(columns)))
        out.write(",\n".join("  (" + ", ".join(sql_str(v) for v in row) + ")"
                             for row in chunk))
        out.write(";\n")


def machine_profile(machine_id, type_name, line_idx):
    if machine_id == 12:
        return "unreliable"
    if type_name == "Lithography" and line_idx < 3:
        return "bottleneck"
    if line_idx == 3:
        return "underused"
    return "normal"


def state_duration(rng, state, profile):
    hours = {
        "running": rng.uniform(2, 8),
        "idle": rng.uniform(0.25, 2),
        "stopped": rng.uniform(0.1, 1.0),
        "maintenance": rng.uniform(2, 6),
    }[state] * DURATION_SCALE[profile].get(state, 1.0)
    return timedelta(minutes=max(1, round(hours * 60)))


def build_events(rng, machine_id, profile):
    """Contiguous state timeline from START; the last event stays open."""
    weights = STATE_WEIGHTS[profile]
    events = []
    t = START
    state = "running"
    while True:
        end = t + state_duration(rng, state, profile)
        if end >= REF_NOW:
            events.append([machine_id, state, t, None])
            return events
        events.append([machine_id, state, t, end])
        t = end
        choices = [s for s in weights if s != state]
        state = rng.choices(choices, [weights[s] for s in choices])[0]


def running_seconds(events, w_start, w_end):
    total = 0.0
    for _, state, s, e in events:
        if state != "running":
            continue
        e = e or REF_NOW
        overlap = (min(e, w_end) - max(s, w_start)).total_seconds()
        if overlap > 0:
            total += overlap
    return total


def main():
    rng = random.Random(SEED)

    lines = [(i + 1, name, loc) for i, (name, loc) in enumerate(LINES)]

    machines, events, util = [], [], []
    machines_by_line_type = {}
    for line_idx, (line_id, _, _) in enumerate(lines):
        for type_name, prefix, per_hour, _ in MACHINE_TYPES:
            machine_id = len(machines) + 1
            name = "%s-%s%d" % (prefix, "ABCD"[line_idx], 1)
            profile = machine_profile(machine_id, type_name, line_idx)
            m_events = build_events(rng, machine_id, profile)
            status = m_events[-1][1]
            machines.append((machine_id, name, type_name, status, line_id))
            machines_by_line_type[(line_id, type_name)] = machine_id
            events.extend(m_events)

            w = START
            while w < REF_NOW:
                secs = running_seconds(m_events, w, w + UTIL_WINDOW)
                rate = round(secs / UTIL_WINDOW.total_seconds() * 100, 2)
                workload = int(round(secs / 3600 * per_hour * rng.uniform(0.85, 1.1)))
                util.append((machine_id, w, rate, workload))
                w += UTIL_WINDOW

    jobs, job_machines = [], []
    product_names = [p for p, _ in PRODUCTS]
    product_weights = [w for _, w in PRODUCTS]
    job_starts = sorted(START + timedelta(minutes=rng.randint(0, 33 * 24 * 60))
                        for _ in range(160))
    for job_id, start in enumerate(job_starts, 1):
        product = rng.choices(product_names, product_weights)[0]
        line_id = 4 if product == "Pilot Process Lot" else rng.choice([1, 1, 2, 2, 3])
        quantity = rng.choice([25, 25, 25, 25, 13, 50])
        if start >= REF_NOW:
            jobs.append((job_id, product, start, None, quantity, "scheduled"))
            continue

        cancel_after = rng.randint(1, 5) if rng.random() < 0.05 else None
        t = start
        steps = []
        for seq, (type_name, _, _, (lo, hi)) in enumerate(MACHINE_TYPES, 1):
            # Lots queue longest in front of lithography.
            wait_hours = rng.uniform(2, 8) if type_name == "Lithography" else rng.uniform(0.5, 3)
            if seq > 1:
                t += timedelta(minutes=round(wait_hours * 60))
            proc = timedelta(minutes=round(rng.uniform(lo, hi) * quantity / 25))
            if t + proc > REF_NOW:
                break
            t += proc
            steps.append((job_id, machines_by_line_type[(line_id, type_name)], proc, seq))
            if cancel_after == seq:
                break

        if cancel_after is not None and len(steps) == cancel_after:
            status, end = "cancelled", t
        elif len(steps) == len(MACHINE_TYPES):
            status, end = "completed", t
        else:
            status, end = "in_progress", None
        jobs.append((job_id, product, start, end, quantity, status))
        job_machines.extend(steps)

    events = [(i, *e) for i, e in enumerate(events, 1)]
    util = [(i, *u) for i, u in enumerate(util, 1)]

    with open(OUT_PATH, "w") as out:
        out.write("-- =====================================================================\n")
        out.write("-- CSE 412 Midterm - Part 2: Populate the database\n")
        out.write("-- GENERATED by Project/scripts/generate_data.py (seed %d). Do not edit.\n" % SEED)
        out.write("-- Synthetic fab data for the 30 days ending %s.\n" % REF_NOW)
        out.write("-- Run after 01_schema.sql.\n")
        out.write("-- =====================================================================\n")
        out.write("\nBEGIN;\n")
        write_inserts(out, "production_line", ["line_id", "line_name", "location"], lines)
        write_inserts(out, "machine",
                      ["machine_id", "machine_name", "machine_type", "status", "line_id"], machines)
        write_inserts(out, "machine_event",
                      ["event_id", "machine_id", "event_type", "start_time", "end_time"], events)
        write_inserts(out, "utilization_record",
                      ["record_id", "machine_id", "record_time", "utilization_rate", "workload"], util)
        write_inserts(out, "production_job",
                      ["job_id", "product_name", "start_time", "end_time", "quantity", "status"], jobs)
        write_inserts(out, "job_machine",
                      ["job_id", "machine_id", "processing_time", "sequence_number"], job_machines)

        out.write("\n-- Explicit ids were inserted, so move each SERIAL sequence past them.\n")
        for table, col in [("production_line", "line_id"), ("machine", "machine_id"),
                           ("machine_event", "event_id"), ("utilization_record", "record_id"),
                           ("production_job", "job_id")]:
            out.write("SELECT setval(pg_get_serial_sequence('%s', '%s'), (SELECT MAX(%s) FROM %s));\n"
                      % (table, col, col, table))
        out.write("\nCOMMIT;\n")

    print("wrote %s: %d lines, %d machines, %d events, %d utilization records, "
          "%d jobs, %d job_machine rows"
          % (os.path.normpath(OUT_PATH), len(lines), len(machines), len(events),
             len(util), len(jobs), len(job_machines)))


if __name__ == "__main__":
    main()
