// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { migrateZoyaDatabase } from "./zoya-database-schema";

it("preserves legacy Codex links when enabling OpenCode and migrates only once", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE projection_provider_sessions(
 id TEXT PRIMARY KEY,thread_id TEXT, provider TEXT CHECK(provider IN ('codex','claude')),external_session_id TEXT,
 model TEXT,effort TEXT,state TEXT,created_at TEXT,updated_at TEXT,resume_cursor TEXT,last_event_sequence INTEGER);
 CREATE TABLE projection_turns(turn_id TEXT PRIMARY KEY,provider_session_id TEXT REFERENCES projection_provider_sessions(id) ON DELETE SET NULL);
 CREATE TABLE projection_threads(thread_id TEXT PRIMARY KEY,agent_id TEXT,title TEXT,active_turn_id TEXT,created_at TEXT,updated_at TEXT,last_event_sequence INTEGER);
 INSERT INTO projection_threads VALUES('t','agent','title',NULL,'now','now',1);
 INSERT INTO projection_provider_sessions VALUES('s','t','codex','ext','old','medium','active','now','now',NULL,1);
 INSERT INTO projection_turns VALUES('turn','s');`);
    migrateZoyaDatabase(db);
    migrateZoyaDatabase(db);
    expect(db.prepare("SELECT provider_session_id FROM projection_turns").get()).toMatchObject({
      provider_session_id: "s",
    });
    expect(db.prepare("SELECT provider FROM projection_provider_sessions").get()).toMatchObject({ provider: "codex" });
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally {
    db.close();
  }
});
