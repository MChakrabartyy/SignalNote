-- Feedback items from various sources
CREATE TABLE IF NOT EXISTS feedback (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL,           -- 'support', 'discord', 'github', 'twitter', 'email'
    product_area TEXT NOT NULL,     -- 'onboarding', 'billing', 'security', 'performance'
    text TEXT NOT NULL,
    sentiment TEXT,                 -- 'positive', 'negative', 'neutral' (optional, can be null)
    created_at TEXT NOT NULL        -- ISO 8601 timestamp
);

-- Generated narratives (the insights)
CREATE TABLE IF NOT EXISTS narratives (
    id TEXT PRIMARY KEY,
    product_area TEXT NOT NULL,
    window_start TEXT NOT NULL,     -- ISO 8601
    window_end TEXT NOT NULL,       -- ISO 8601
    change_type TEXT NOT NULL,      -- 'volume_spike', 'sentiment_shift', etc.
    narrative_json TEXT NOT NULL,   -- Raw JSON from AI (for structured access)
    narrative_text TEXT NOT NULL,   -- Formatted human-readable version
    confidence TEXT NOT NULL,       -- 'low', 'medium', 'high'
    metrics_json TEXT,              -- Store the detection metrics for audit
    created_at TEXT NOT NULL
);

-- Link narratives to evidence (feedback items)
CREATE TABLE IF NOT EXISTS narrative_evidence (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    narrative_id TEXT NOT NULL,
    feedback_id TEXT NOT NULL,
    FOREIGN KEY (narrative_id) REFERENCES narratives(id),
    FOREIGN KEY (feedback_id) REFERENCES feedback(id)
);

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS idx_feedback_product_area ON feedback(product_area);
CREATE INDEX IF NOT EXISTS idx_feedback_created_at ON feedback(created_at);
CREATE INDEX IF NOT EXISTS idx_narratives_created_at ON narratives(created_at);
CREATE INDEX IF NOT EXISTS idx_narrative_evidence_narrative ON narrative_evidence(narrative_id);
