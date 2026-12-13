-- Premium balance is independent of extraction credits. No initial grants.
CREATE TABLE crystal_ledger (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  kind TEXT NOT NULL CHECK (kind IN ('grant', 'purchase')),
  amount INTEGER NOT NULL CHECK (typeof(amount) = 'integer' AND
    ((kind='grant' AND amount>0) OR (kind='purchase' AND amount<0))),
  created_at INTEGER NOT NULL
);
CREATE INDEX crystal_by_account ON crystal_ledger(account_id);
