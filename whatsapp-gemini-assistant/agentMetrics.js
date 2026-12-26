const fs = require('fs');
const path = require('path');

const METRICS_PATH = path.resolve(__dirname, 'agent_metrics.json');

class AgentMetrics {
  constructor() {
    this.data = this.load();
  }

  load() {
    try {
      if (fs.existsSync(METRICS_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(METRICS_PATH, 'utf-8'));
        if (parsed && typeof parsed === 'object' && parsed.agents) return parsed;
      }
    } catch {}
    return {
      startedAt: new Date().toISOString(),
      agents: {}
    };
  }

  save() {
    try {
      fs.writeFileSync(METRICS_PATH, JSON.stringify(this.data, null, 2), 'utf-8');
    } catch {}
  }

  ensureAgent(agentId = 'wholesale') {
    const id = String(agentId || 'wholesale').trim() || 'wholesale';
    if (!this.data.agents[id]) {
      this.data.agents[id] = {
        agentId: id,
        geminiRequests: 0,
        promptTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        dbReads: 0,
        dbWrites: 0,
        dbGets: 0,
        lastActiveAt: null
      };
    }
    return this.data.agents[id];
  }

  recordGeminiUsage(agentId, usageMetadata = null) {
    const a = this.ensureAgent(agentId);
    a.geminiRequests += 1;
    if (usageMetadata) {
      const prompt = Number(usageMetadata.promptTokenCount) || 0;
      const output = Number(usageMetadata.candidatesTokenCount) || 0;
      const total = Number(usageMetadata.totalTokenCount) || (prompt + output);
      a.promptTokens += prompt;
      a.outputTokens += output;
      a.totalTokens += total;
    }
    a.lastActiveAt = new Date().toISOString();
    this.save();
  }

  recordDbOp(agentId, opType = 'read', count = 1) {
    const a = this.ensureAgent(agentId);
    const n = Math.max(1, Number(count) || 1);
    if (opType === 'write') a.dbWrites += n;
    else if (opType === 'get') a.dbGets += n;
    else a.dbReads += n;
    a.lastActiveAt = new Date().toISOString();
    this.save();
  }

  getSummary() {
    const agents = Object.values(this.data.agents).sort((a, b) => (b.totalTokens || 0) - (a.totalTokens || 0));
    const totals = agents.reduce((acc, a) => {
      acc.geminiRequests += a.geminiRequests || 0;
      acc.promptTokens += a.promptTokens || 0;
      acc.outputTokens += a.outputTokens || 0;
      acc.totalTokens += a.totalTokens || 0;
      acc.dbReads += a.dbReads || 0;
      acc.dbWrites += a.dbWrites || 0;
      acc.dbGets += a.dbGets || 0;
      return acc;
    }, { geminiRequests: 0, promptTokens: 0, outputTokens: 0, totalTokens: 0, dbReads: 0, dbWrites: 0, dbGets: 0 });
    return { startedAt: this.data.startedAt, totals, agents };
  }
}

module.exports = new AgentMetrics();
