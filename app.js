(() => {
  'use strict';

  const STORAGE_KEY = 'lar_e_conta_v1';
  const SYNC_KEY = 'lar_e_conta_sync_v1';
  const THEME_KEY = 'lar_e_conta_theme';

  const MONTHS_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const MONTHS_FULL = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];

  const EXPENSE_CATEGORIES = [
    'Moradia', 'Supermercado', 'Contas da Casa', 'Transporte',
    'Saúde', 'Educação', 'Alimentação Fora', 'Lazer',
    'Vestuário', 'Assinaturas', 'Filhos / Pets', 'Manutenção', 'Outros'
  ];

  const INCOME_CATEGORIES = [
    'Salário', 'Renda Extra', 'Freelance', 'Dividendos / Rendimentos',
    '13º / Férias', 'Reembolso', 'Outros'
  ];

  const PAGE_TITLES = {
    resumo: 'Resumo do Mês',
    lancamentos: 'Lançamentos',
    fixas: 'Contas Fixas vs Variáveis',
    cartoes: 'Cartões e Parcelas',
    metas: 'Reserva e Metas',
    casal: 'Contribuição do Casal'
  };

  let state = null;
  let currentTab = 'resumo';
  let currentMonth = getTodayMonthKey(); // YYYY-MM
  let filters = { search: '', type: 'all', member: 'all', nature: 'all', method: 'all' };
  let privacyHidden = false;
  let demoDismissed = false;
  let syncConfig = loadSyncConfig();
  let syncTimer = null;

  /* ---------------- Utilities ---------------- */

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function getTodayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function getTodayMonthKey() {
    return getTodayISO().slice(0, 7);
  }

  function shiftMonth(monthKey, delta) {
    const [y, m] = monthKey.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  function addMonthsToDate(isoDate, delta) {
    const [y, m, day] = isoDate.split('-').map(Number);
    const targetMonthDate = new Date(y, m - 1 + delta, 1);
    const lastDay = new Date(targetMonthDate.getFullYear(), targetMonthDate.getMonth() + 1, 0).getDate();
    const safeDay = Math.min(day, lastDay);
    return `${targetMonthDate.getFullYear()}-${String(targetMonthDate.getMonth() + 1).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
  }

  function formatMonthLabel(monthKey, full = false) {
    const [y, m] = monthKey.split('-').map(Number);
    const names = full ? MONTHS_FULL : MONTHS_SHORT;
    return `${names[m - 1]} ${y}`;
  }

  function formatBRL(value) {
    const n = Number(value) || 0;
    return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function formatDateBR(iso) {
    if (!iso || iso.length < 10) return '';
    const [y, m, d] = iso.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function memberLabel(member) {
    if (member === 'a') return state.settings.memberA;
    if (member === 'b') return state.settings.memberB;
    return 'Casa';
  }

  function memberBadgeClass(member) {
    if (member === 'a') return 'badge-member-a';
    if (member === 'b') return 'badge-member-b';
    return 'badge-shared';
  }

  function methodLabel(method) {
    const map = {
      pix: 'PIX',
      debito: 'Débito',
      dinheiro: 'Dinheiro',
      cartao: 'Cartão'
    };
    return map[method] || method;
  }

  function toast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 2800);
  }

  function moneySpan(val, cls = '') {
    return `<span class="money tabular ${cls}">${formatBRL(val)}</span>`;
  }

  /* ---------------- Demo & Empty State ---------------- */

  function createEmptyState() {
    return {
      version: 1,
      isDemo: false,
      updatedAt: new Date().toISOString(),
      settings: {
        householdName: 'Nossa Casa',
        memberA: 'Você',
        memberB: 'Esposa',
        splitMode: 'proporcional',
        customPctA: 50,
        emergencyMonths: 6
      },
      cards: [],
      transactions: [],
      goals: [
        {
          id: uid('goal'),
          name: 'Reserva de Emergência',
          type: 'reserva',
          target: 18000,
          deadline: '',
          contributions: []
        }
      ]
    };
  }

  function createDemoState() {
    const cur = getTodayMonthKey();
    const prev1 = shiftMonth(cur, -1);
    const prev2 = shiftMonth(cur, -2);
    const prev3 = shiftMonth(cur, -3);
    const prev4 = shiftMonth(cur, -4);
    const prev5 = shiftMonth(cur, -5);

    const cardAId = 'card_nubank_fam';
    const cardBId = 'card_inter_casa';

    const txs = [];
    const pushTx = (o) => txs.push({
      id: uid('tx'),
      groupId: o.groupId || null,
      type: o.type,
      description: o.description,
      amount: Number(o.amount),
      date: o.date,
      category: o.category,
      member: o.member,
      nature: o.nature || 'variavel',
      method: o.method || 'pix',
      cardId: o.cardId || null,
      installmentIndex: o.installmentIndex || 1,
      installmentTotal: o.installmentTotal || 1,
      paid: o.paid !== undefined ? o.paid : true,
      shared: o.shared !== undefined ? o.shared : true
    });

    // Historical months for clean 6-month chart
    [
      { m: prev5, incA: 5800, incB: 4200, fix: 3450, varE: 3120 },
      { m: prev4, incA: 5800, incB: 4200, fix: 3450, varE: 3680 },
      { m: prev3, incA: 6100, incB: 4200, fix: 3520, varE: 2940 },
      { m: prev2, incA: 5800, incB: 4500, fix: 3520, varE: 3290 },
      { m: prev1, incA: 5800, incB: 4200, fix: 3520, varE: 3810 }
    ].forEach((h) => {
      pushTx({ type: 'receita', description: 'Salário mensal', amount: h.incA, date: `${h.m}-05`, category: 'Salário', member: 'a', nature: 'fixa', method: 'debito' });
      pushTx({ type: 'receita', description: 'Salário mensal', amount: h.incB, date: `${h.m}-05`, category: 'Salário', member: 'b', nature: 'fixa', method: 'debito' });
      pushTx({ type: 'despesa', description: 'Aluguel + Condomínio', amount: 2400, date: `${h.m}-10`, category: 'Moradia', member: 'a', nature: 'fixa', method: 'pix' });
      pushTx({ type: 'despesa', description: 'Energia, água e internet', amount: h.fix - 2400, date: `${h.m}-15`, category: 'Contas da Casa', member: 'b', nature: 'fixa', method: 'debito' });
      pushTx({ type: 'despesa', description: 'Mercado e despesas do mês', amount: h.varE, date: `${h.m}-18`, category: 'Supermercado', member: 'shared', nature: 'variavel', method: 'pix' });
    });

    // Current month detailed realistic family entries
    pushTx({ type: 'receita', description: 'Salário principal', amount: 5800, date: `${cur}-05`, category: 'Salário', member: 'a', nature: 'fixa', method: 'debito', paid: true });
    pushTx({ type: 'receita', description: 'Salário principal', amount: 4200, date: `${cur}-05`, category: 'Salário', member: 'b', nature: 'fixa', method: 'debito', paid: true });
    pushTx({ type: 'receita', description: 'Projeto extra / Freela', amount: 950, date: `${cur}-14`, category: 'Renda Extra', member: 'a', nature: 'variavel', method: 'pix', paid: true });

    // Fixed bills
    pushTx({ type: 'despesa', description: 'Aluguel + Condomínio', amount: 2400, date: `${cur}-10`, category: 'Moradia', member: 'a', nature: 'fixa', method: 'pix', paid: true, shared: true });
    pushTx({ type: 'despesa', description: 'Plano de Saúde Família', amount: 680, date: `${cur}-12`, category: 'Saúde', member: 'a', nature: 'fixa', method: 'debito', paid: true, shared: true });
    pushTx({ type: 'despesa', description: 'Internet Fibra + Celulares', amount: 230, date: `${cur}-15`, category: 'Contas da Casa', member: 'b', nature: 'fixa', method: 'debito', paid: true, shared: true });
    pushTx({ type: 'despesa', description: 'Energia Elétrica', amount: 285, date: `${cur}-20`, category: 'Contas da Casa', member: 'b', nature: 'fixa', method: 'pix', paid: false, shared: true });
    pushTx({ type: 'despesa', description: 'Água e Saneamento', amount: 112, date: `${cur}-22`, category: 'Contas da Casa', member: 'b', nature: 'fixa', method: 'pix', paid: false, shared: true });
    pushTx({ type: 'despesa', description: 'Streamings (Netflix/Spotify)', amount: 95, date: `${cur}-18`, category: 'Assinaturas', member: 'a', nature: 'fixa', method: 'cartao', cardId: cardAId, paid: true, shared: true });

    // Variable expenses
    pushTx({ type: 'despesa', description: 'Supermercado do mês', amount: 980, date: `${cur}-08`, category: 'Supermercado', member: 'b', nature: 'variavel', method: 'debito', paid: true, shared: true });
    pushTx({ type: 'despesa', description: 'Hortifruti e açougue', amount: 340, date: `${cur}-16`, category: 'Supermercado', member: 'a', nature: 'variavel', method: 'pix', paid: true, shared: true });
    pushTx({ type: 'despesa', description: 'Combustível', amount: 320, date: `${cur}-11`, category: 'Transporte', member: 'a', nature: 'variavel', method: 'cartao', cardId: cardAId, paid: true, shared: true });
    pushTx({ type: 'despesa', description: 'Jantar comemorativo', amount: 215, date: `${cur}-13`, category: 'Alimentação Fora', member: 'b', nature: 'variavel', method: 'cartao', cardId: cardBId, paid: true, shared: true });
    pushTx({ type: 'despesa', description: 'Farmácia', amount: 148, date: `${cur}-19`, category: 'Saúde', member: 'b', nature: 'variavel', method: 'pix', paid: true, shared: true });

    // Installment purchases spanning past, current, and future months!
    const geladeiraGroup = uid('grp');
    const geladeiraStart = addMonthsToDate(`${cur}-04`, -1);
    for (let i = 0; i < 6; i++) {
      const dt = addMonthsToDate(geladeiraStart, i);
      pushTx({
        groupId: geladeiraGroup,
        type: 'despesa',
        description: 'Geladeira Nova Inverter',
        amount: 550,
        date: dt,
        category: 'Moradia',
        member: 'a',
        nature: 'variavel',
        method: 'cartao',
        cardId: cardAId,
        installmentIndex: i + 1,
        installmentTotal: 6,
        paid: dt.slice(0, 7) < cur,
        shared: true
      });
    }

    const pneuGroup = uid('grp');
    for (let i = 0; i < 4; i++) {
      const dt = addMonthsToDate(`${cur}-06`, i);
      pushTx({
        groupId: pneuGroup,
        type: 'despesa',
        description: 'Pneus do carro',
        amount: 310,
        date: dt,
        category: 'Transporte',
        member: 'b',
        nature: 'variavel',
        method: 'cartao',
        cardId: cardBId,
        installmentIndex: i + 1,
        installmentTotal: 4,
        paid: false,
        shared: true
      });
    }

    return {
      version: 1,
      isDemo: true,
      updatedAt: new Date().toISOString(),
      settings: {
        householdName: 'Nossa Casa',
        memberA: 'João',
        memberB: 'Maria',
        splitMode: 'proporcional',
        customPctA: 55,
        emergencyMonths: 6
      },
      cards: [
        { id: cardAId, name: 'Nubank Família', owner: 'a', limit: 8500, closeDay: 3, dueDay: 10 },
        { id: cardBId, name: 'Inter Casa', owner: 'b', limit: 4500, closeDay: 12, dueDay: 20 }
      ],
      transactions: txs,
      goals: [
        {
          id: 'goal_reserva',
          name: 'Reserva de Emergência',
          type: 'reserva',
          target: 22812,
          deadline: '',
          contributions: [
            { id: uid('c'), amount: 5200, member: 'a', date: `${prev2}-10`, note: 'Aporte inicial' },
            { id: uid('c'), amount: 3800, member: 'b', date: `${prev1}-10`, note: 'Aporte inicial' },
            { id: uid('c'), amount: 1500, member: 'a', date: `${cur}-08`, note: 'Sobra do salário' },
            { id: uid('c'), amount: 1000, member: 'b', date: `${cur}-09`, note: 'Sobra do salário' }
          ]
        },
        {
          id: 'goal_viagem',
          name: 'Viagem em Família',
          type: 'meta',
          target: 8000,
          deadline: addMonthsToDate(`${cur}-01`, 9),
          contributions: [
            { id: uid('c'), amount: 1400, member: 'a', date: `${prev1}-15`, note: 'Reserva viagem' },
            { id: uid('c'), amount: 1100, member: 'b', date: `${cur}-12`, note: 'Aporte mensal' }
          ]
        },
        {
          id: 'goal_carro',
          name: 'Troca de Carro / Entrada',
          type: 'meta',
          target: 25000,
          deadline: addMonthsToDate(`${cur}-01`, 18),
          contributions: [
            { id: uid('c'), amount: 3500, member: 'shared', date: `${prev2}-20`, note: 'Venda itens usados + economia' }
          ]
        }
      ]
    };
  }

  /* ---------------- Storage & Optional Free Supabase Sync ---------------- */

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.settings && Array.isArray(parsed.transactions)) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('Falha ao ler localStorage:', err);
    }
    return createDemoState();
  }

  function loadSyncConfig() {
    try {
      const raw = localStorage.getItem(SYNC_KEY);
      return raw ? JSON.parse(raw) : { url: '', key: '', code: '' };
    } catch {
      return { url: '', key: '', code: '' };
    }
  }

  function isSyncConfigured() {
    return Boolean(syncConfig && syncConfig.url && syncConfig.key && syncConfig.code && syncConfig.code.length >= 8);
  }

  function saveState(skipSync = false) {
    state.updatedAt = new Date().toISOString();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      toast('Aviso: limite de armazenamento local atingido. Faça um backup JSON.');
    }
    updateHeaderBrand();
    if (!skipSync && isSyncConfigured()) {
      clearTimeout(syncTimer);
      syncTimer = setTimeout(() => pushToSupabase(true), 700);
    }
  }

  function updateSyncBadge(statusText, online = false) {
    const textEl = document.getElementById('syncStatusText');
    const dotEl = document.getElementById('syncDot');
    if (textEl) textEl.textContent = statusText;
    if (dotEl) dotEl.classList.toggle('online', online);
  }

  async function pushToSupabase(silent = false) {
    if (!isSyncConfigured()) return false;
    const url = syncConfig.url.replace(/\/$/, '') + '/rest/v1/family_budgets';
    try {
      updateSyncBadge('Sincronizando...', true);
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': syncConfig.key,
          'Authorization': `Bearer ${syncConfig.key}`,
          'Prefer': 'resolution=merge-duplicates,return=minimal'
        },
        body: JSON.stringify({
          household_code: syncConfig.code,
          data: state,
          updated_at: state.updatedAt
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      updateSyncBadge('Nuvem sincronizada', true);
      if (!silent) toast('Dados salvos na nuvem com sucesso!');
      return true;
    } catch (err) {
      console.warn('Erro sync Supabase (push):', err);
      updateSyncBadge('Offline (salvo local)', false);
      if (!silent) toast('Não foi possível sincronizar. Verifique URL, Chave e SQL.');
      return false;
    }
  }

  async function pullFromSupabase(silent = false) {
    if (!isSyncConfigured()) return false;
    const base = syncConfig.url.replace(/\/$/, '');
    const url = `${base}/rest/v1/family_budgets?household_code=eq.${encodeURIComponent(syncConfig.code)}&select=data,updated_at`;
    try {
      updateSyncBadge('Verificando nuvem...', true);
      const res = await fetch(url, {
        headers: {
          'apikey': syncConfig.key,
          'Authorization': `Bearer ${syncConfig.key}`
        }
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = await res.json();
      if (rows && rows.length > 0 && rows[0].data) {
        state = rows[0].data;
        saveState(true);
        render();
        updateSyncBadge('Nuvem sincronizada', true);
        if (!silent) toast('Dados atualizados da nuvem!');
        return true;
      } else {
        if (!silent) toast('Nenhum dado encontrado para este código ainda.');
        updateSyncBadge('Conectado (aguardando envio)', true);
        return false;
      }
    } catch (err) {
      console.warn('Erro sync Supabase (pull):', err);
      updateSyncBadge('Offline (salvo local)', false);
      if (!silent) toast('Falha ao baixar da nuvem. Confira os dados de conexão.');
      return false;
    }
  }

  /* ---------------- Calculations ---------------- */

  function getMonthTransactions(monthKey) {
    return state.transactions
      .filter((tx) => tx.date && tx.date.slice(0, 7) === monthKey)
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  function calcMonthMetrics(monthKey) {
    const txs = getMonthTransactions(monthKey);
    let income = 0;
    let expense = 0;
    let fixedTotal = 0;
    let fixedPaid = 0;
    let variableTotal = 0;
    let cardTotal = 0;
    let pendingCount = 0;
    let pendingAmount = 0;
    const byCategory = {};

    txs.forEach((tx) => {
      if (tx.type === 'receita') {
        income += tx.amount;
      } else {
        expense += tx.amount;
        if (tx.nature === 'fixa') {
          fixedTotal += tx.amount;
          if (tx.paid) fixedPaid += tx.amount;
        } else {
          variableTotal += tx.amount;
        }
        if (tx.method === 'cartao') cardTotal += tx.amount;
        if (!tx.paid) {
          pendingCount++;
          pendingAmount += tx.amount;
        }
        byCategory[tx.category] = (byCategory[tx.category] || 0) + tx.amount;
      }
    });

    const balance = income - expense;
    const savingsRate = income > 0 ? Math.max(-999, ((income - expense) / income) * 100) : 0;

    return {
      txs,
      income,
      expense,
      balance,
      savingsRate,
      fixedTotal,
      fixedPaid,
      fixedPending: fixedTotal - fixedPaid,
      variableTotal,
      cardTotal,
      pendingCount,
      pendingAmount,
      byCategory
    };
  }

  function calcGoalCurrent(goal) {
    return (goal.contributions || []).reduce((acc, c) => acc + Number(c.amount || 0), 0);
  }

  function calcEmergencyTarget() {
    const m = calcMonthMetrics(currentMonth);
    const months = Math.max(1, Number(state.settings.emergencyMonths) || 6);
    if (m.fixedTotal > 0) return m.fixedTotal * months;
    const reserva = state.goals.find((g) => g.type === 'reserva');
    return reserva ? reserva.target : 0;
  }

  function calcCoupleSplit(monthKey) {
    const txs = getMonthTransactions(monthKey);
    let incA = 0, incB = 0;
    let paidSharedA = 0, paidSharedB = 0, paidSharedJoint = 0;
    let personalA = 0, personalB = 0;

    txs.forEach((tx) => {
      if (tx.type === 'receita') {
        if (tx.member === 'a') incA += tx.amount;
        else if (tx.member === 'b') incB += tx.amount;
        else { incA += tx.amount / 2; incB += tx.amount / 2; }
      } else {
        if (tx.shared !== false) {
          if (tx.member === 'a') paidSharedA += tx.amount;
          else if (tx.member === 'b') paidSharedB += tx.amount;
          else paidSharedJoint += tx.amount;
        } else {
          if (tx.member === 'a') personalA += tx.amount;
          else if (tx.member === 'b') personalB += tx.amount;
        }
      }
    });

    // Contributions made to goals in this month
    let goalA = 0, goalB = 0, goalJoint = 0;
    state.goals.forEach((g) => {
      (g.contributions || []).forEach((c) => {
        if (c.date && c.date.slice(0, 7) === monthKey && c.amount > 0) {
          if (c.member === 'a') goalA += c.amount;
          else if (c.member === 'b') goalB += c.amount;
          else goalJoint += c.amount;
        }
      });
    });

    const totalInc = incA + incB;
    const totalSharedToSplit = paidSharedA + paidSharedB; // joint account excluded from transfer calc
    let sharePctA = 0.5;
    if (state.settings.splitMode === 'proporcional') {
      sharePctA = totalInc > 0 ? incA / totalInc : 0.5;
    } else if (state.settings.splitMode === 'personalizado') {
      sharePctA = Math.min(1, Math.max(0, (Number(state.settings.customPctA) || 50) / 100));
    }
    const sharePctB = 1 - sharePctA;

    const shouldPayA = totalSharedToSplit * sharePctA;
    const shouldPayB = totalSharedToSplit * sharePctB;
    const diffA = paidSharedA - shouldPayA; // positive = A paid more than fair share

    return {
      incA, incB, totalInc,
      paidSharedA, paidSharedB, paidSharedJoint,
      totalShared: paidSharedA + paidSharedB + paidSharedJoint,
      personalA, personalB,
      goalA, goalB, goalJoint,
      sharePctA, sharePctB,
      shouldPayA, shouldPayB,
      diffA
    };
  }

  function calcCardStats(card, monthKey) {
    const monthTxs = state.transactions.filter(
      (tx) => tx.type === 'despesa' && tx.method === 'cartao' && tx.cardId === card.id && tx.date.slice(0, 7) === monthKey
    );
    const billTotal = monthTxs.reduce((s, t) => s + t.amount, 0);
    const allUnpaidFuture = state.transactions
      .filter((tx) => tx.type === 'despesa' && tx.method === 'cartao' && tx.cardId === card.id && !tx.paid)
      .reduce((s, t) => s + t.amount, 0);
    const usedLimit = Math.max(billTotal, allUnpaidFuture);
    const availLimit = Math.max(0, (Number(card.limit) || 0) - usedLimit);
    const unpaidInMonth = monthTxs.filter((t) => !t.paid).length;
    return { monthTxs, billTotal, usedLimit, availLimit, unpaidInMonth };
  }

  /* ---------------- SVG 6-Month Chart ---------------- */

  function renderTrendChart(monthKey) {
    const series = [];
    for (let i = 5; i >= 0; i--) {
      const mk = shiftMonth(monthKey, -i);
      const metrics = calcMonthMetrics(mk);
      const [, m] = mk.split('-').map(Number);
      series.push({
        label: MONTHS_SHORT[m - 1],
        monthKey: mk,
        income: metrics.income,
        expense: metrics.expense
      });
    }

    const maxVal = Math.max(1000, ...series.flatMap((s) => [s.income, s.expense]));
    const W = 560;
    const H = 210;
    const padL = 12;
    const padR = 12;
    const padT = 18;
    const padB = 34;
    const chartW = W - padL - padR;
    const chartH = H - padT - padB;
    const groupW = chartW / series.length;
    const barW = Math.min(26, groupW * 0.28);

    const gridLines = [0, 0.25, 0.5, 0.75, 1].map((t) => {
      const y = padT + chartH - t * chartH;
      return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="${t === 0 ? '' : '3 3'}" stroke-width="1"/>`;
    }).join('');

    const bars = series.map((s, idx) => {
      const cx = padL + idx * groupW + groupW / 2;
      const incH = (s.income / maxVal) * chartH;
      const expH = (s.expense / maxVal) * chartH;
      const isCur = s.monthKey === monthKey;
      const yInc = padT + chartH - incH;
      const yExp = padT + chartH - expH;
      return `
        <g>
          <rect x="${cx - barW - 3}" y="${yInc}" width="${barW}" height="${Math.max(2, incH)}" rx="4" fill="var(--success)" opacity="${isCur ? '1' : '0.72'}">
            <title>${s.label}: Entradas ${formatBRL(s.income)}</title>
          </rect>
          <rect x="${cx + 3}" y="${yExp}" width="${barW}" height="${Math.max(2, expH)}" rx="4" fill="var(--danger)" opacity="${isCur ? '1' : '0.68'}">
            <title>${s.label}: Saídas ${formatBRL(s.expense)}</title>
          </rect>
          <text x="${cx}" y="${H - 12}" text-anchor="middle" font-size="12" font-weight="${isCur ? '700' : '500'}" fill="${isCur ? 'var(--text)' : 'var(--text-muted)'}">${s.label}</text>
        </g>
      `;
    }).join('');

    return `
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Comparativo de entradas e saídas dos últimos 6 meses">
        ${gridLines}
        ${bars}
      </svg>
    `;
  }

  /* ---------------- View Renderers ---------------- */

  function renderResumo() {
    const m = calcMonthMetrics(currentMonth);
    const split = calcCoupleSplit(currentMonth);
    const reserva = state.goals.find((g) => g.type === 'reserva');
    const reservaCur = reserva ? calcGoalCurrent(reserva) : 0;
    const reservaTarget = calcEmergencyTarget();
    const reservaPct = reservaTarget > 0 ? Math.min(100, Math.round((reservaCur / reservaTarget) * 100)) : 0;

    const totalExp = Math.max(1, m.expense);
    const fixedPct = Math.round((m.fixedTotal / totalExp) * 100);
    const varNoCard = Math.max(0, m.expense - m.fixedTotal - m.cardTotal);
    const varNoCardPct = Math.round((varNoCard / totalExp) * 100);
    const cardOnlyNonFixed = m.txs.filter((t) => t.type === 'despesa' && t.method === 'cartao' && t.nature !== 'fixa').reduce((s, t) => s + t.amount, 0);
    const cardPct = Math.round((cardOnlyNonFixed / totalExp) * 100);

    const topCats = Object.entries(m.byCategory)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    const pendingBills = m.txs.filter((t) => t.type === 'despesa' && !t.paid && t.method !== 'cartao').sort((a, b) => a.date.localeCompare(b.date));
    const recentTxs = m.txs.slice(0, 5);

    return `
      <div class="grid-4">
        <div class="card">
          <div class="kpi-label">Entradas</div>
          <div class="kpi-value text-success">${moneySpan(m.income)}</div>
          <div class="kpi-foot">${state.settings.memberA}: ${moneySpan(split.incA)} · ${state.settings.memberB}: ${moneySpan(split.incB)}</div>
        </div>
        <div class="card">
          <div class="kpi-label">Saídas</div>
          <div class="kpi-value text-danger">${moneySpan(m.expense)}</div>
          <div class="kpi-foot">${m.pendingCount > 0 ? `${m.pendingCount} pendente(s)` : 'Tudo em dia neste mês'}</div>
        </div>
        <div class="card">
          <div class="kpi-label">Saldo do mês</div>
          <div class="kpi-value ${m.balance >= 0 ? 'text-success' : 'text-danger'}">${moneySpan(m.balance)}</div>
          <div class="kpi-foot">${m.income > 0 ? `Taxa de economia: ${m.savingsRate.toFixed(1)}%` : 'Registre suas entradas'}</div>
        </div>
        <div class="card">
          <div class="kpi-label">Faturas de cartão</div>
          <div class="kpi-value">${moneySpan(m.cardTotal)}</div>
          <div class="kpi-foot">${m.expense > 0 ? `${Math.round((m.cardTotal / m.expense) * 100)}% das saídas` : 'Nenhuma compra no cartão'}</div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Entradas vs Saídas (6 meses)</h2>
              <p class="card-sub">Evolução mensal da família</p>
            </div>
            <div class="legend">
              <span><span class="legend-dot" style="background:var(--success);"></span>Entradas</span>
              <span><span class="legend-dot" style="background:var(--danger);"></span>Saídas</span>
            </div>
          </div>
          ${renderTrendChart(currentMonth)}
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Para onde foi o dinheiro</h2>
              <p class="card-sub">Divisão por categoria em ${formatMonthLabel(currentMonth)}</p>
            </div>
          </div>
          ${topCats.length === 0 ? `<div class="empty-state"><p>Nenhuma despesa registrada neste mês.</p></div>` : `
            <div class="stack-sm">
              ${topCats.map(([cat, val]) => {
                const pct = Math.round((val / totalExp) * 100);
                return `
                  <div class="cat-row">
                    <div class="cat-row-top">
                      <span class="font-semibold">${escapeHtml(cat)}</span>
                      <span>${moneySpan(val)} <span class="text-muted">(${pct}%)</span></span>
                    </div>
                    <div class="progress">
                      <div class="progress-fill" style="width:${pct}%"></div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </div>
      </div>

      <div class="grid-3">
        <div class="card">
          <div class="card-header" style="margin-bottom:10px;">
            <h2 class="card-title">Fixas vs Variáveis</h2>
            <button type="button" class="btn btn-ghost btn-sm" data-goto="fixas">Ver</button>
          </div>
          <div class="split-bar">
            <div class="split-seg" style="width:${fixedPct}%;background:var(--primary);" title="Fixas"></div>
            <div class="split-seg" style="width:${cardPct}%;background:var(--warning);" title="Cartão variável"></div>
            <div class="split-seg" style="width:${Math.max(0, 100 - fixedPct - cardPct)}%;background:var(--member-b);" title="Outras variáveis"></div>
          </div>
          <div class="stack-sm mt-2 text-sm">
            <div class="row-between"><span><span class="legend-dot" style="background:var(--primary);"></span>Contas fixas</span><strong>${moneySpan(m.fixedTotal)}</strong></div>
            <div class="row-between"><span><span class="legend-dot" style="background:var(--warning);"></span>Cartão (variáveis/parcelas)</span><strong>${moneySpan(cardOnlyNonFixed)}</strong></div>
            <div class="row-between"><span><span class="legend-dot" style="background:var(--member-b);"></span>Outras variáveis</span><strong>${moneySpan(Math.max(0, m.expense - m.fixedTotal - cardOnlyNonFixed))}</strong></div>
          </div>
        </div>

        <div class="card">
          <div class="card-header" style="margin-bottom:10px;">
            <h2 class="card-title">Reserva de Emergência</h2>
            <button type="button" class="btn btn-ghost btn-sm" data-goto="metas">Ver</button>
          </div>
          <div class="kpi-value" style="font-size:20px;">${moneySpan(reservaCur)}</div>
          <div class="text-sm text-muted mt-1">Meta sugerida (${state.settings.emergencyMonths}m de fixas): ${moneySpan(reservaTarget)}</div>
          <div class="progress mt-2">
            <div class="progress-fill" style="width:${reservaPct}%"></div>
          </div>
          <div class="row-between text-sm mt-1">
            <span class="font-semibold">${reservaPct}% concluído</span>
            <span class="text-muted">Falta ${moneySpan(Math.max(0, reservaTarget - reservaCur))}</span>
          </div>
        </div>

        <div class="card">
          <div class="card-header" style="margin-bottom:10px;">
            <h2 class="card-title">Acerto do Casal</h2>
            <button type="button" class="btn btn-ghost btn-sm" data-goto="casal">Ver</button>
          </div>
          ${state.settings.splitMode === 'caixa_unico' ? `
            <p class="text-sm text-muted" style="margin:0;">Modo <strong>Caixa Único</strong> ativo: todas as despesas são controladas juntas, sem acerto individual.</p>
            <div class="mt-2 font-semibold">Total conjunto: ${moneySpan(split.totalShared)}</div>
          ` : Math.abs(split.diffA) < 1 ? `
            <div class="font-semibold text-success">Tudo quitado entre vocês neste mês!</div>
            <div class="text-sm text-muted mt-1">Contribuição equilibrada de acordo com a regra escolhida.</div>
          ` : `
            <div class="text-sm text-muted">Para ficar justo neste mês:</div>
            <div class="kpi-value" style="font-size:19px;margin-top:4px;">${moneySpan(Math.abs(split.diffA))}</div>
            <div class="text-sm mt-1">
              <strong>${escapeHtml(split.diffA > 0 ? state.settings.memberB : state.settings.memberA)}</strong> → <strong>${escapeHtml(split.diffA > 0 ? state.settings.memberA : state.settings.memberB)}</strong>
            </div>
          `}
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Contas pendentes do mês</h2>
            <button type="button" class="btn btn-ghost btn-sm" data-goto="fixas">Gerenciar</button>
          </div>
          ${pendingBills.length === 0 ? `<div class="empty-state" style="padding:18px;"><p style="margin:0;">Nenhuma conta pendente fora do cartão!</p></div>` : `
            <div class="tx-list">
              ${pendingBills.map((tx) => `
                <div class="tx-row">
                  <button type="button" class="status-toggle" data-toggle-paid="${tx.id}" title="Marcar como pago" aria-label="Marcar como pago">✓</button>
                  <div class="tx-main">
                    <div class="tx-title">${escapeHtml(tx.description)}</div>
                    <div class="tx-meta">Vence em ${formatDateBR(tx.date)} · ${escapeHtml(memberLabel(tx.member))}</div>
                  </div>
                  <div class="tx-amount text-warning">${moneySpan(tx.amount)}</div>
                </div>
              `).join('')}
            </div>
          `}
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Últimos lançamentos</h2>
            <button type="button" class="btn btn-ghost btn-sm" data-goto="lancamentos">Ver todos</button>
          </div>
          ${recentTxs.length === 0 ? `<div class="empty-state" style="padding:18px;"><p style="margin:0;">Sem lançamentos neste mês.</p></div>` : `
            <div class="tx-list">
              ${recentTxs.map((tx) => `
                <div class="tx-row" style="cursor:pointer;" data-edit-tx="${tx.id}">
                  <div class="tx-main">
                    <div class="tx-title">
                      ${escapeHtml(tx.description)}
                      ${tx.installmentTotal > 1 ? `<span class="badge">${tx.installmentIndex}/${tx.installmentTotal}</span>` : ''}
                    </div>
                    <div class="tx-meta">${formatDateBR(tx.date)} · ${escapeHtml(tx.category)} · ${escapeHtml(memberLabel(tx.member))}</div>
                  </div>
                  <div class="tx-amount ${tx.type === 'receita' ? 'text-success' : 'text-danger'}">
                    ${tx.type === 'receita' ? '+' : '-'}${moneySpan(tx.amount)}
                  </div>
                </div>
              `).join('')}
            </div>
          `}
        </div>
      </div>
    `;
  }

  function renderLancamentos() {
    let txs = getMonthTransactions(currentMonth);
    if (filters.type !== 'all') txs = txs.filter((t) => t.type === filters.type);
    if (filters.member !== 'all') txs = txs.filter((t) => t.member === filters.member);
    if (filters.nature !== 'all') txs = txs.filter((t) => t.nature === filters.nature);
    if (filters.method !== 'all') txs = txs.filter((t) => t.method === filters.method);
    if (filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      txs = txs.filter((t) => t.description.toLowerCase().includes(q) || t.category.toLowerCase().includes(q));
    }

    const totalIn = txs.filter((t) => t.type === 'receita').reduce((s, t) => s + t.amount, 0);
    const totalOut = txs.filter((t) => t.type === 'despesa').reduce((s, t) => s + t.amount, 0);

    return `
      <div class="card">
        <div class="filters">
          <input class="input search-input" id="fltSearch" type="search" placeholder="Buscar descrição ou categoria..." value="${escapeHtml(filters.search)}" />
          <select class="select" id="fltType" aria-label="Filtrar por tipo">
            <option value="all" ${filters.type === 'all' ? 'selected' : ''}>Todos tipos</option>
            <option value="receita" ${filters.type === 'receita' ? 'selected' : ''}>Entradas</option>
            <option value="despesa" ${filters.type === 'despesa' ? 'selected' : ''}>Saídas</option>
          </select>
          <select class="select" id="fltMember" aria-label="Filtrar por pessoa">
            <option value="all" ${filters.member === 'all' ? 'selected' : ''}>Todos</option>
            <option value="a" ${filters.member === 'a' ? 'selected' : ''}>${escapeHtml(state.settings.memberA)}</option>
            <option value="b" ${filters.member === 'b' ? 'selected' : ''}>${escapeHtml(state.settings.memberB)}</option>
            <option value="shared" ${filters.member === 'shared' ? 'selected' : ''}>Casa</option>
          </select>
          <select class="select" id="fltNature" aria-label="Filtrar por natureza">
            <option value="all" ${filters.nature === 'all' ? 'selected' : ''}>Fixas e Variáveis</option>
            <option value="fixa" ${filters.nature === 'fixa' ? 'selected' : ''}>Só Fixas</option>
            <option value="variavel" ${filters.nature === 'variavel' ? 'selected' : ''}>Só Variáveis</option>
          </select>
          <select class="select" id="fltMethod" aria-label="Filtrar por forma">
            <option value="all" ${filters.method === 'all' ? 'selected' : ''}>Todas formas</option>
            <option value="pix" ${filters.method === 'pix' ? 'selected' : ''}>PIX</option>
            <option value="debito" ${filters.method === 'debito' ? 'selected' : ''}>Débito</option>
            <option value="dinheiro" ${filters.method === 'dinheiro' ? 'selected' : ''}>Dinheiro</option>
            <option value="cartao" ${filters.method === 'cartao' ? 'selected' : ''}>Cartão</option>
          </select>
        </div>
        <div class="row-wrap mt-2 text-sm text-muted">
          <span>${txs.length} lançamento(s)</span>
          <span>·</span>
          <span>Entradas: <strong class="text-success">${moneySpan(totalIn)}</strong></span>
          <span>·</span>
          <span>Saídas: <strong class="text-danger">${moneySpan(totalOut)}</strong></span>
          <span>·</span>
          <span>Saldo filtrado: <strong class="${totalIn - totalOut >= 0 ? 'text-success' : 'text-danger'}">${moneySpan(totalIn - totalOut)}</strong></span>
        </div>
      </div>

      <div class="card">
        ${txs.length === 0 ? `
          <div class="empty-state">
            <div class="font-bold">Nenhum lançamento encontrado</div>
            <p>Clique em "Lançar" para adicionar entradas ou despesas em ${formatMonthLabel(currentMonth)}.</p>
            <button type="button" class="btn btn-primary" data-action="new-tx">+ Novo lançamento</button>
          </div>
        ` : `
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th style="width:40px;">Pago</th>
                  <th>Data</th>
                  <th>Descrição</th>
                  <th>Categoria</th>
                  <th>Quem</th>
                  <th>Forma</th>
                  <th style="text-align:right;">Valor</th>
                  <th style="width:60px;"></th>
                </tr>
              </thead>
              <tbody>
                ${txs.map((tx) => `
                  <tr>
                    <td>
                      <button type="button" class="status-toggle ${tx.paid ? 'paid' : ''}" data-toggle-paid="${tx.id}" title="${tx.paid ? 'Pago/Recebido' : 'Pendente'}">✓</button>
                    </td>
                    <td class="tabular text-sm">${formatDateBR(tx.date)}</td>
                    <td>
                      <div class="font-semibold">${escapeHtml(tx.description)}</div>
                      <div class="row-wrap" style="gap:4px;margin-top:2px;">
                        ${tx.nature === 'fixa' ? '<span class="badge">Fixa</span>' : ''}
                        ${tx.installmentTotal > 1 ? `<span class="badge badge-warning">${tx.installmentIndex}/${tx.installmentTotal}</span>` : ''}
                        ${tx.type === 'despesa' && tx.shared === false ? '<span class="badge">Individual</span>' : ''}
                      </div>
                    </td>
                    <td class="text-sm">${escapeHtml(tx.category)}</td>
                    <td><span class="badge ${memberBadgeClass(tx.member)}">${escapeHtml(memberLabel(tx.member))}</span></td>
                    <td class="text-sm">${escapeHtml(methodLabel(tx.method))}</td>
                    <td style="text-align:right;" class="font-bold ${tx.type === 'receita' ? 'text-success' : 'text-danger'}">
                      ${tx.type === 'receita' ? '+' : '-'}${moneySpan(tx.amount)}
                    </td>
                    <td style="text-align:right;">
                      <button type="button" class="btn btn-ghost btn-sm" data-edit-tx="${tx.id}">Editar</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;
  }

  function renderFixas() {
    const m = calcMonthMetrics(currentMonth);
    const fixed = m.txs.filter((t) => t.type === 'despesa' && t.nature === 'fixa').sort((a, b) => a.date.localeCompare(b.date));
    const variable = m.txs.filter((t) => t.type === 'despesa' && t.nature !== 'fixa').sort((a, b) => b.amount - a.amount);
    const prevKey = shiftMonth(currentMonth, -1);
    const prevFixedCount = state.transactions.filter((t) => t.type === 'despesa' && t.nature === 'fixa' && t.date.slice(0, 7) === prevKey).length;
    const paidPct = m.fixedTotal > 0 ? Math.round((m.fixedPaid / m.fixedTotal) * 100) : 0;

    return `
      <div class="grid-3">
        <div class="card">
          <div class="kpi-label">Total de contas fixas</div>
          <div class="kpi-value">${moneySpan(m.fixedTotal)}</div>
          <div class="kpi-foot">${fixed.length} conta(s) · ${m.income > 0 ? `${Math.round((m.fixedTotal / m.income) * 100)}% da renda` : '—'}</div>
        </div>
        <div class="card">
          <div class="kpi-label">Já pago / Pendente</div>
          <div class="kpi-value text-success">${moneySpan(m.fixedPaid)}</div>
          <div class="kpi-foot">Falta pagar: <strong class="text-warning">${moneySpan(m.fixedPending)}</strong></div>
        </div>
        <div class="card">
          <div class="kpi-label">Total de gastos variáveis</div>
          <div class="kpi-value text-danger">${moneySpan(m.variableTotal)}</div>
          <div class="kpi-foot">${variable.length} lançamento(s) (inclui parcelas)</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Contas fixas de ${formatMonthLabel(currentMonth, true)}</h2>
            <p class="card-sub">Marque o quadradinho conforme for pagando cada conta do mês</p>
          </div>
          <div class="row-wrap">
            ${prevFixedCount > 0 ? `<button type="button" class="btn btn-sm" id="btnCopyFixed">Copiar fixas de ${formatMonthLabel(prevKey)}</button>` : ''}
            <button type="button" class="btn btn-primary btn-sm" data-action="new-fixed">+ Nova fixa</button>
          </div>
        </div>

        ${fixed.length > 0 ? `
          <div style="margin-bottom:14px;">
            <div class="row-between text-sm" style="margin-bottom:4px;">
              <span>Progresso de pagamento das fixas</span>
              <strong>${paidPct}%</strong>
            </div>
            <div class="progress"><div class="progress-fill" style="width:${paidPct}%"></div></div>
          </div>
        ` : ''}

        ${fixed.length === 0 ? `
          <div class="empty-state">
            <div class="font-bold">Nenhuma conta fixa neste mês</div>
            <p>Cadastre aluguel, energia, internet, escola ou copie as contas fixas do mês anterior.</p>
          </div>
        ` : `
          <div class="tx-list">
            ${fixed.map((tx) => `
              <div class="tx-row">
                <button type="button" class="status-toggle ${tx.paid ? 'paid' : ''}" data-toggle-paid="${tx.id}" aria-label="Alternar pagamento">✓</button>
                <div class="tx-main" style="cursor:pointer;" data-edit-tx="${tx.id}">
                  <div class="tx-title">
                    ${escapeHtml(tx.description)}
                    <span class="badge ${tx.paid ? 'badge-success' : 'badge-warning'}">${tx.paid ? 'Pago' : 'Pendente'}</span>
                  </div>
                  <div class="tx-meta">Venc. ${formatDateBR(tx.date)} · ${escapeHtml(tx.category)} · ${escapeHtml(methodLabel(tx.method))} · ${escapeHtml(memberLabel(tx.member))}</div>
                </div>
                <div class="tx-right">
                  <span class="tx-amount">${moneySpan(tx.amount)}</span>
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Gastos variáveis do mês</h2>
            <p class="card-sub">Ordenados do maior para o menor para facilitar onde economizar</p>
          </div>
          <button type="button" class="btn btn-sm" data-action="new-tx">+ Novo gasto</button>
        </div>
        ${variable.length === 0 ? `<div class="empty-state"><p style="margin:0;">Sem gastos variáveis neste mês.</p></div>` : `
          <div class="tx-list">
            ${variable.map((tx) => `
              <div class="tx-row" style="cursor:pointer;" data-edit-tx="${tx.id}">
                <div class="tx-main">
                  <div class="tx-title">
                    ${escapeHtml(tx.description)}
                    ${tx.installmentTotal > 1 ? `<span class="badge badge-warning">${tx.installmentIndex}/${tx.installmentTotal}</span>` : ''}
                  </div>
                  <div class="tx-meta">${formatDateBR(tx.date)} · ${escapeHtml(tx.category)} · ${escapeHtml(methodLabel(tx.method))} · ${escapeHtml(memberLabel(tx.member))}</div>
                </div>
                <div class="tx-amount text-danger">${moneySpan(tx.amount)}</div>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    `;
  }

  function renderCartoes() {
    const cards = state.cards;
    // Active installment groups visible in current month or future
    const groupsMap = new Map();
    state.transactions.forEach((tx) => {
      if (tx.type === 'despesa' && tx.installmentTotal > 1 && tx.groupId) {
        if (!groupsMap.has(tx.groupId)) groupsMap.set(tx.groupId, []);
        groupsMap.get(tx.groupId).push(tx);
      }
    });

    const activeGroups = [];
    groupsMap.forEach((items, groupId) => {
      items.sort((a, b) => a.installmentIndex - b.installmentIndex);
      const last = items[items.length - 1];
      if (last.date.slice(0, 7) >= currentMonth) {
        const paidCount = items.filter((i) => i.paid || i.date.slice(0, 7) < currentMonth).length;
        const totalAmount = items.reduce((s, i) => s + i.amount, 0);
        const curItem = items.find((i) => i.date.slice(0, 7) === currentMonth);
        const card = state.cards.find((c) => c.id === items[0].cardId);
        activeGroups.push({
          groupId,
          description: items[0].description,
          category: items[0].category,
          member: items[0].member,
          cardName: card ? card.name : 'Cartão',
          installmentTotal: items[0].installmentTotal,
          installmentValue: items[0].amount,
          totalAmount,
          paidCount,
          remainingCount: items.length - paidCount,
          curItem,
          endMonth: last.date.slice(0, 7)
        });
      }
    });

    const totalBills = cards.reduce((s, c) => s + calcCardStats(c, currentMonth).billTotal, 0);
    const totalLimit = cards.reduce((s, c) => s + (Number(c.limit) || 0), 0);
    const totalUsed = cards.reduce((s, c) => s + calcCardStats(c, currentMonth).usedLimit, 0);

    return `
      <div class="row-between">
        <div class="text-sm text-muted">
          Faturas em ${formatMonthLabel(currentMonth)}: <strong>${moneySpan(totalBills)}</strong>
          ${totalLimit > 0 ? ` · Limite comprometido: <strong>${moneySpan(totalUsed)}</strong> de ${moneySpan(totalLimit)}` : ''}
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm" id="btnNewCard">+ Novo cartão</button>
          <button type="button" class="btn btn-primary btn-sm" data-action="new-card-tx">+ Compra no cartão</button>
        </div>
      </div>

      ${cards.length === 0 ? `
        <div class="card empty-state">
          <div class="font-bold">Nenhum cartão cadastrado</div>
          <p>Adicione seus cartões para acompanhar faturas, limite comprometido e compras parceladas automaticamente.</p>
          <button type="button" class="btn btn-primary" id="btnNewCardEmpty">+ Adicionar cartão</button>
        </div>
      ` : `
        <div class="grid-2">
          ${cards.map((card) => {
            const st = calcCardStats(card, currentMonth);
            const pct = card.limit > 0 ? Math.min(100, Math.round((st.usedLimit / card.limit) * 100)) : 0;
            return `
              <div class="credit-card-box">
                <div class="cc-top">
                  <div>
                    <div class="cc-name">${escapeHtml(card.name)}</div>
                    <div class="cc-dates">Fecha dia ${card.closeDay} · Vence dia ${card.dueDay} · <span class="badge ${memberBadgeClass(card.owner)}">${escapeHtml(memberLabel(card.owner))}</span></div>
                  </div>
                  <button type="button" class="btn btn-ghost btn-sm" data-edit-card="${card.id}">Editar</button>
                </div>

                <div>
                  <div class="text-sm text-muted">Fatura de ${formatMonthLabel(currentMonth)}</div>
                  <div class="cc-bill">${moneySpan(st.billTotal)}</div>
                </div>

                <div>
                  <div class="row-between text-sm" style="margin-bottom:4px;">
                    <span class="text-muted">Limite comprometido (${pct}%)</span>
                    <span>Disponível: <strong>${moneySpan(st.availLimit)}</strong></span>
                  </div>
                  <div class="progress">
                    <div class="progress-fill ${pct >= 85 ? 'danger' : pct >= 60 ? 'warning' : ''}" style="width:${pct}%"></div>
                  </div>
                </div>

                <div class="row-between">
                  <span class="text-sm text-muted">${st.monthTxs.length} lançamento(s) na fatura</span>
                  ${st.monthTxs.length > 0 ? (
                    st.unpaidInMonth > 0
                      ? `<button type="button" class="btn btn-primary btn-sm" data-pay-card="${card.id}">Marcar fatura paga</button>`
                      : `<span class="badge badge-success">Fatura paga</span>`
                  ) : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Compras parceladas ativas</h2>
            <p class="card-sub">O sistema projeta automaticamente cada parcela nos meses futuros</p>
          </div>
        </div>
        ${activeGroups.length === 0 ? `<div class="empty-state"><p style="margin:0;">Nenhuma compra parcelada ativa a partir de ${formatMonthLabel(currentMonth)}.</p></div>` : `
          <div class="stack-md">
            ${activeGroups.map((g) => {
              const pct = Math.round((g.paidCount / g.installmentTotal) * 100);
              return `
                <div style="border-bottom:1px solid var(--border);padding-bottom:12px;">
                  <div class="row-between" style="align-items:flex-start;">
                    <div>
                      <div class="font-bold">${escapeHtml(g.description)} ${g.curItem ? `<span class="badge badge-warning">${g.curItem.installmentIndex}/${g.installmentTotal}</span>` : ''}</div>
                      <div class="text-sm text-muted">${escapeHtml(g.cardName)} · ${escapeHtml(memberLabel(g.member))} · termina em ${formatMonthLabel(g.endMonth)}</div>
                    </div>
                    <div style="text-align:right;">
                      <div class="font-bold">${moneySpan(g.installmentValue)}<span class="text-sm text-muted">/mês</span></div>
                      <div class="text-sm text-muted">Total: ${moneySpan(g.totalAmount)}</div>
                    </div>
                  </div>
                  <div class="progress mt-1"><div class="progress-fill" style="width:${pct}%"></div></div>
                  <div class="row-between text-sm mt-1 text-muted">
                    <span>${g.paidCount} de ${g.installmentTotal} quitada(s)/anterior(es)</span>
                    <span>Restam ${g.remainingCount} parcela(s) (${moneySpan(g.remainingCount * g.installmentValue)})</span>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>
    `;
  }

  function renderMetas() {
    const m = calcMonthMetrics(currentMonth);
    const monthlySurplus = Math.max(0, m.balance);
    const totalSaved = state.goals.reduce((s, g) => s + calcGoalCurrent(g), 0);

    return `
      <div class="row-between">
        <div class="text-sm text-muted">
          Total guardado em metas e reserva: <strong class="text-success">${moneySpan(totalSaved)}</strong>
          ${monthlySurplus > 0 ? ` · Sobra atual no mês: <strong>${moneySpan(monthlySurplus)}</strong>` : ''}
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btnNewGoal">+ Nova meta</button>
      </div>

      <div class="grid-2">
        ${state.goals.map((goal) => {
          const isEmergency = goal.type === 'reserva';
          const current = calcGoalCurrent(goal);
          const suggested = isEmergency ? calcEmergencyTarget() : goal.target;
          const target = isEmergency && suggested > 0 ? suggested : goal.target;
          const pct = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
          const missing = Math.max(0, target - current);
          const etaMonths = monthlySurplus > 0 && missing > 0 ? Math.ceil(missing / monthlySurplus) : null;

          const byA = (goal.contributions || []).filter((c) => c.member === 'a').reduce((s, c) => s + Number(c.amount), 0);
          const byB = (goal.contributions || []).filter((c) => c.member === 'b').reduce((s, c) => s + Number(c.amount), 0);

          return `
            <div class="goal-card ${isEmergency ? 'emergency' : ''}">
              <div class="row-between" style="align-items:flex-start;">
                <div>
                  <div class="row-wrap" style="gap:6px;">
                    <span class="font-bold" style="font-size:16px;">${escapeHtml(goal.name)}</span>
                    ${isEmergency ? `<span class="badge badge-success">Essencial</span>` : ''}
                  </div>
                  <div class="text-sm text-muted">
                    ${isEmergency
                      ? `Baseado em ${state.settings.emergencyMonths}× suas contas fixas (${moneySpan(m.fixedTotal)}/mês)`
                      : goal.deadline ? `Prazo: ${formatDateBR(goal.deadline)}` : 'Sem prazo definido'}
                  </div>
                </div>
                <button type="button" class="btn btn-ghost btn-sm" data-edit-goal="${goal.id}">Editar</button>
              </div>

              <div>
                <div class="row-between" style="align-items:baseline;">
                  <div class="kpi-value" style="font-size:22px;">${moneySpan(current)}</div>
                  <div class="text-sm text-muted">de ${moneySpan(target)} (${pct}%)</div>
                </div>
                <div class="progress mt-1">
                  <div class="progress-fill" style="width:${pct}%"></div>
                </div>
              </div>

              <div class="text-sm text-muted">
                ${missing === 0
                  ? '<strong class="text-success">Meta atingida! Parabéns ao casal!</strong>'
                  : `Faltam <strong>${moneySpan(missing)}</strong>${etaMonths ? ` (aprox. ${etaMonths} ${etaMonths === 1 ? 'mês' : 'meses'} com a sobra atual)` : ''}`}
              </div>

              <div class="row-wrap text-sm text-muted">
                <span>${escapeHtml(state.settings.memberA)}: <strong>${moneySpan(byA)}</strong></span>
                <span>·</span>
                <span>${escapeHtml(state.settings.memberB)}: <strong>${moneySpan(byB)}</strong></span>
              </div>

              <div class="goal-actions">
                <button type="button" class="btn btn-primary btn-sm" data-contrib-goal="${goal.id}" data-dir="add">+ Aportar</button>
                <button type="button" class="btn btn-sm" data-contrib-goal="${goal.id}" data-dir="withdraw">Resgatar</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Histórico recente de aportes e resgates</h2>
        </div>
        ${(() => {
          const all = [];
          state.goals.forEach((g) => {
            (g.contributions || []).forEach((c) => all.push({ ...c, goalName: g.name }));
          });
          all.sort((a, b) => b.date.localeCompare(a.date));
          const top = all.slice(0, 10);
          if (top.length === 0) return `<div class="empty-state"><p style="margin:0;">Nenhum aporte registrado ainda.</p></div>`;
          return `
            <div class="tx-list">
              ${top.map((c) => `
                <div class="tx-row">
                  <div class="tx-main">
                    <div class="tx-title">${escapeHtml(c.goalName)} <span class="badge ${memberBadgeClass(c.member)}">${escapeHtml(memberLabel(c.member))}</span></div>
                    <div class="tx-meta">${formatDateBR(c.date)}${c.note ? ` · ${escapeHtml(c.note)}` : ''}</div>
                  </div>
                  <div class="tx-amount ${c.amount >= 0 ? 'text-success' : 'text-danger'}">
                    ${c.amount >= 0 ? '+' : ''}${moneySpan(c.amount)}
                  </div>
                </div>
              `).join('')}
            </div>
          `;
        })()}
      </div>
    `;
  }

  function renderCasal() {
    const sp = calcCoupleSplit(currentMonth);
    const modeLabels = {
      proporcional: 'Proporcional à renda de cada um',
      '50_50': '50% / 50% (partes iguais)',
      caixa_unico: 'Caixa único (sem acerto individual)',
      personalizado: `Personalizado (${state.settings.customPctA}% / ${100 - state.settings.customPctA}%)`
    };
    const incPctA = sp.totalInc > 0 ? Math.round((sp.incA / sp.totalInc) * 100) : 50;
    const paidBase = Math.max(1, sp.paidSharedA + sp.paidSharedB);
    const paidPctA = Math.round((sp.paidSharedA / paidBase) * 100);

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Regra de divisão da casa</h2>
            <p class="card-sub">Atual: <strong>${modeLabels[state.settings.splitMode] || ''}</strong></p>
          </div>
          <button type="button" class="btn btn-sm" id="btnOpenSettingsInline">Alterar regra ou nomes</button>
        </div>

        ${state.settings.splitMode === 'caixa_unico' ? `
          <div class="settlement-box">
            <div>
              <div class="settlement-title">Caixa único familiar</div>
              <div class="settlement-desc">Vocês juntam tudo no mesmo orçamento. Abaixo está a transparência de receitas, pagamentos e aportes de cada um em ${formatMonthLabel(currentMonth)}.</div>
            </div>
          </div>
        ` : Math.abs(sp.diffA) < 1 ? `
          <div class="settlement-box">
            <div>
              <div class="settlement-title">Contas equilibradas!</div>
              <div class="settlement-desc">Em ${formatMonthLabel(currentMonth)}, cada um contribuiu exatamente dentro do combinado.</div>
            </div>
          </div>
        ` : `
          <div class="settlement-box">
            <div>
              <div class="settlement-title">Acerto sugerido em ${formatMonthLabel(currentMonth)}</div>
              <div class="settlement-desc">
                <strong>${escapeHtml(sp.diffA > 0 ? state.settings.memberB : state.settings.memberA)}</strong> transfere <strong>${moneySpan(Math.abs(sp.diffA))}</strong> para <strong>${escapeHtml(sp.diffA > 0 ? state.settings.memberA : state.settings.memberB)}</strong> para equilibrar as contas da casa.
              </div>
            </div>
            <div style="font-size:22px;font-weight:800;color:var(--primary);">${moneySpan(Math.abs(sp.diffA))}</div>
          </div>
        `}
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="row-between" style="margin-bottom:10px;">
            <span class="font-bold" style="font-size:16px;">${escapeHtml(state.settings.memberA)}</span>
            <span class="badge badge-member-a">${Math.round(sp.sharePctA * 100)}% da divisão</span>
          </div>
          <div class="stack-sm text-sm">
            <div class="row-between"><span class="text-muted">Entradas no mês</span><strong class="text-success">${moneySpan(sp.incA)}</strong></div>
            <div class="row-between"><span class="text-muted">Pagou em contas da casa</span><strong>${moneySpan(sp.paidSharedA)}</strong></div>
            ${state.settings.splitMode !== 'caixa_unico' ? `
              <div class="row-between"><span class="text-muted">Parte justa pelas regras</span><strong>${moneySpan(sp.shouldPayA)}</strong></div>
              <div class="row-between">
                <span class="text-muted">Diferença</span>
                <strong class="${sp.diffA >= 0 ? 'text-success' : 'text-warning'}">${sp.diffA >= 0 ? `Pagou ${moneySpan(sp.diffA)} a mais` : `Falta ${moneySpan(Math.abs(sp.diffA))}`}</strong>
              </div>
            ` : ''}
            <div class="row-between"><span class="text-muted">Aportou em metas no mês</span><strong>${moneySpan(sp.goalA)}</strong></div>
            ${sp.personalA > 0 ? `<div class="row-between"><span class="text-muted">Gastos individuais (fora da divisão)</span><span>${moneySpan(sp.personalA)}</span></div>` : ''}
          </div>
        </div>

        <div class="card">
          <div class="row-between" style="margin-bottom:10px;">
            <span class="font-bold" style="font-size:16px;">${escapeHtml(state.settings.memberB)}</span>
            <span class="badge badge-member-b">${Math.round(sp.sharePctB * 100)}% da divisão</span>
          </div>
          <div class="stack-sm text-sm">
            <div class="row-between"><span class="text-muted">Entradas no mês</span><strong class="text-success">${moneySpan(sp.incB)}</strong></div>
            <div class="row-between"><span class="text-muted">Pagou em contas da casa</span><strong>${moneySpan(sp.paidSharedB)}</strong></div>
            ${state.settings.splitMode !== 'caixa_unico' ? `
              <div class="row-between"><span class="text-muted">Parte justa pelas regras</span><strong>${moneySpan(sp.shouldPayB)}</strong></div>
              <div class="row-between">
                <span class="text-muted">Diferença</span>
                <strong class="${sp.diffA <= 0 ? 'text-success' : 'text-warning'}">${sp.diffA <= 0 ? `Pagou ${moneySpan(Math.abs(sp.diffA))} a mais` : `Falta ${moneySpan(sp.diffA)}`}</strong>
              </div>
            ` : ''}
            <div class="row-between"><span class="text-muted">Aportou em metas no mês</span><strong>${moneySpan(sp.goalB)}</strong></div>
            ${sp.personalB > 0 ? `<div class="row-between"><span class="text-muted">Gastos individuais (fora da divisão)</span><span>${moneySpan(sp.personalB)}</span></div>` : ''}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Comparativo visual de participação</h2>
        </div>
        <div class="stack-md">
          <div>
            <div class="row-between text-sm" style="margin-bottom:6px;">
              <span><strong>Entradas:</strong> ${escapeHtml(state.settings.memberA)} (${incPctA}%)</span>
              <span>${escapeHtml(state.settings.memberB)} (${100 - incPctA}%)</span>
            </div>
            <div class="split-bar" style="height:14px;">
              <div class="split-seg" style="width:${incPctA}%;background:var(--member-a);"></div>
              <div class="split-seg" style="width:${100 - incPctA}%;background:var(--member-b);"></div>
            </div>
          </div>

          <div>
            <div class="row-between text-sm" style="margin-bottom:6px;">
              <span><strong>Despesas pagas (direto):</strong> ${escapeHtml(state.settings.memberA)} (${paidPctA}%)</span>
              <span>${escapeHtml(state.settings.memberB)} (${100 - paidPctA}%)</span>
            </div>
            <div class="split-bar" style="height:14px;">
              <div class="split-seg" style="width:${paidPctA}%;background:var(--member-a);"></div>
              <div class="split-seg" style="width:${100 - paidPctA}%;background:var(--member-b);"></div>
            </div>
          </div>

          ${sp.paidSharedJoint > 0 ? `
            <div class="text-sm text-muted">
              Despesas pagas pela conta conjunta ("Casa"): <strong>${moneySpan(sp.paidSharedJoint)}</strong> (não entram no acerto individual).
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  /* ---------------- Main Render ---------------- */

  function updateHeaderBrand() {
    document.getElementById('sidebarBrandName').textContent = state.settings.householdName || 'Lar & Conta';
    document.getElementById('sidebarCoupleSub').textContent = `${state.settings.memberA} & ${state.settings.memberB}`;
    document.getElementById('currentMonthLabel').textContent = formatMonthLabel(currentMonth);
    document.getElementById('pageTitle').textContent = PAGE_TITLES[currentTab] || 'Resumo';
    document.getElementById('demoBanner').classList.toggle('hidden', !state.isDemo || demoDismissed);
    document.body.classList.toggle('privacy-blur', privacyHidden);
  }

  function render() {
    updateHeaderBrand();

    document.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === currentTab);
    });

    const container = document.getElementById('viewContainer');
    let html = '';
    if (currentTab === 'resumo') html = renderResumo();
    else if (currentTab === 'lancamentos') html = renderLancamentos();
    else if (currentTab === 'fixas') html = renderFixas();
    else if (currentTab === 'cartoes') html = renderCartoes();
    else if (currentTab === 'metas') html = renderMetas();
    else if (currentTab === 'casal') html = renderCasal();
    container.innerHTML = html;

    bindViewEvents();
  }

  function bindViewEvents() {
    document.querySelectorAll('[data-goto]').forEach((el) => {
      el.addEventListener('click', () => {
        currentTab = el.dataset.goto;
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    document.querySelectorAll('[data-toggle-paid]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const tx = state.transactions.find((t) => t.id === el.dataset.togglePaid);
        if (!tx) return;
        tx.paid = !tx.paid;
        saveState();
        render();
        toast(tx.paid ? 'Marcado como pago/recebido.' : 'Marcado como pendente.');
      });
    });

    document.querySelectorAll('[data-edit-tx]').forEach((el) => {
      el.addEventListener('click', () => openTxModal(el.dataset.editTx));
    });

    document.querySelectorAll('[data-action="new-tx"]').forEach((el) => el.addEventListener('click', () => openTxModal()));
    document.querySelectorAll('[data-action="new-fixed"]').forEach((el) => el.addEventListener('click', () => openTxModal(null, { nature: 'fixa', type: 'despesa' })));
    document.querySelectorAll('[data-action="new-card-tx"]').forEach((el) => el.addEventListener('click', () => openTxModal(null, { method: 'cartao', type: 'despesa' })));

    // Filters
    const fltSearch = document.getElementById('fltSearch');
    if (fltSearch) {
      fltSearch.addEventListener('input', (e) => {
        filters.search = e.target.value;
        const pos = e.target.selectionStart;
        render();
        const next = document.getElementById('fltSearch');
        if (next) { next.focus(); next.setSelectionRange(pos, pos); }
      });
    }
    ['fltType', 'fltMember', 'fltNature', 'fltMethod'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('change', (e) => {
          const key = id.replace('flt', '').toLowerCase();
          filters[key] = e.target.value;
          render();
        });
      }
    });

    // Copy fixed bills from previous month
    const btnCopyFixed = document.getElementById('btnCopyFixed');
    if (btnCopyFixed) {
      btnCopyFixed.addEventListener('click', () => {
        const prevKey = shiftMonth(currentMonth, -1);
        const prevFixed = state.transactions.filter((t) => t.type === 'despesa' && t.nature === 'fixa' && t.date.slice(0, 7) === prevKey);
        const curFixedKeys = new Set(
          state.transactions
            .filter((t) => t.type === 'despesa' && t.nature === 'fixa' && t.date.slice(0, 7) === currentMonth)
            .map((t) => t.description.toLowerCase())
        );
        let added = 0;
        prevFixed.forEach((pf) => {
          if (!curFixedKeys.has(pf.description.toLowerCase())) {
            state.transactions.push({
              ...pf,
              id: uid('tx'),
              groupId: null,
              date: addMonthsToDate(pf.date, 1),
              paid: false,
              installmentIndex: 1,
              installmentTotal: 1
            });
            added++;
          }
        });
        if (added > 0) {
          saveState();
          render();
          toast(`${added} conta(s) fixa(s) copiada(s) para ${formatMonthLabel(currentMonth)}!`);
        } else {
          toast('Todas as contas fixas do mês anterior já existem neste mês.');
        }
      });
    }

    // Cards
    const btnNewCard = document.getElementById('btnNewCard');
    if (btnNewCard) btnNewCard.addEventListener('click', () => openCardModal());
    const btnNewCardEmpty = document.getElementById('btnNewCardEmpty');
    if (btnNewCardEmpty) btnNewCardEmpty.addEventListener('click', () => openCardModal());
    document.querySelectorAll('[data-edit-card]').forEach((el) => el.addEventListener('click', () => openCardModal(el.dataset.editCard)));
    document.querySelectorAll('[data-pay-card]').forEach((el) => {
      el.addEventListener('click', () => {
        const cardId = el.dataset.payCard;
        state.transactions.forEach((tx) => {
          if (tx.type === 'despesa' && tx.method === 'cartao' && tx.cardId === cardId && tx.date.slice(0, 7) === currentMonth) {
            tx.paid = true;
          }
        });
        saveState();
        render();
        toast('Fatura marcada como paga!');
      });
    });

    // Goals
    const btnNewGoal = document.getElementById('btnNewGoal');
    if (btnNewGoal) btnNewGoal.addEventListener('click', () => openGoalModal());
    document.querySelectorAll('[data-edit-goal]').forEach((el) => el.addEventListener('click', () => openGoalModal(el.dataset.editGoal)));
    document.querySelectorAll('[data-contrib-goal]').forEach((el) => {
      el.addEventListener('click', () => openContribModal(el.dataset.contribGoal, el.dataset.dir));
    });

    const btnOpenSettingsInline = document.getElementById('btnOpenSettingsInline');
    if (btnOpenSettingsInline) btnOpenSettingsInline.addEventListener('click', openSettingsModal);
  }

  /* ---------------- Modals ---------------- */

  function openModal(id) {
    document.getElementById(id).classList.remove('hidden');
  }

  function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
  }

  function populateMemberSelect(selectId, includeShared = true) {
    const el = document.getElementById(selectId);
    const opts = [
      `<option value="a">${escapeHtml(state.settings.memberA)}</option>`,
      `<option value="b">${escapeHtml(state.settings.memberB)}</option>`
    ];
    if (includeShared) opts.push(`<option value="shared">Casa (conjunto)</option>`);
    el.innerHTML = opts.join('');
  }

  let activeTxType = 'despesa';

  function updateTxModalFields() {
    const isExp = activeTxType === 'despesa';
    document.getElementById('tabExpense').classList.toggle('active', isExp);
    document.getElementById('tabIncome').classList.toggle('active', !isExp);

    const catEl = document.getElementById('txCategory');
    const prevCat = catEl.value;
    const list = isExp ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
    catEl.innerHTML = list.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    if (list.includes(prevCat)) catEl.value = prevCat;

    document.getElementById('txNatureWrap').classList.toggle('hidden', !isExp);
    document.getElementById('txSharedWrap').classList.toggle('hidden', !isExp);

    const isCard = isExp && document.getElementById('txMethod').value === 'cartao';
    const isEditing = Boolean(document.getElementById('txId').value);
    document.getElementById('txCardWrap').classList.toggle('hidden', !isCard);
    document.getElementById('txInstallmentsWrap').classList.toggle('hidden', !isCard || isEditing);
    updateInstallmentHint();
  }

  function updateInstallmentHint() {
    const wrap = document.getElementById('txInstallmentHintWrap');
    const hint = document.getElementById('txInstallmentHint');
    const isCard = activeTxType === 'despesa' && document.getElementById('txMethod').value === 'cartao';
    const isEditing = Boolean(document.getElementById('txId').value);
    const n = Number(document.getElementById('txInstallments').value) || 1;
    const val = Number(document.getElementById('txAmount').value) || 0;
    if (isCard && !isEditing && n > 1 && val > 0) {
      wrap.style.display = 'block';
      hint.textContent = `Serão geradas ${n} parcelas de ${formatBRL(val / n)} nos próximos ${n} meses.`;
    } else {
      wrap.style.display = 'none';
    }
  }

  function openTxModal(editId = null, defaults = {}) {
    document.getElementById('txForm').reset();
    populateMemberSelect('txMember', true);

    const cardSelect = document.getElementById('txCardId');
    if (state.cards.length === 0) {
      cardSelect.innerHTML = `<option value="">Nenhum cartão (cadastre na aba Cartões)</option>`;
    } else {
      cardSelect.innerHTML = state.cards.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
    }

    const instSelect = document.getElementById('txInstallments');
    instSelect.innerHTML = Array.from({ length: 24 }, (_, i) => i + 1)
      .map((n) => `<option value="${n}">${n === 1 ? '1x (à vista)' : `${n}x`}</option>`).join('');

    const delBtn = document.getElementById('btnDeleteTx');

    if (editId) {
      const tx = state.transactions.find((t) => t.id === editId);
      if (!tx) return;
      document.getElementById('txModalTitle').textContent = tx.installmentTotal > 1 ? `Editar parcela (${tx.installmentIndex}/${tx.installmentTotal})` : 'Editar lançamento';
      document.getElementById('txId').value = tx.id;
      activeTxType = tx.type;
      updateTxModalFields();
      document.getElementById('txDesc').value = tx.description;
      document.getElementById('txAmount').value = tx.amount;
      document.getElementById('txDate').value = tx.date;
      document.getElementById('txCategory').value = tx.category;
      document.getElementById('txMember').value = tx.member;
      document.getElementById('txNature').value = tx.nature || 'variavel';
      document.getElementById('txMethod').value = tx.method || 'pix';
      if (tx.cardId) document.getElementById('txCardId').value = tx.cardId;
      document.getElementById('txPaid').checked = tx.paid;
      document.getElementById('txShared').checked = tx.shared !== false;
      delBtn.classList.remove('hidden');
      updateTxModalFields();
    } else {
      document.getElementById('txModalTitle').textContent = 'Novo lançamento';
      document.getElementById('txId').value = '';
      activeTxType = defaults.type || 'despesa';
      document.getElementById('txDate').value = currentMonth === getTodayMonthKey() ? getTodayISO() : `${currentMonth}-10`;
      document.getElementById('txNature').value = defaults.nature || 'variavel';
      document.getElementById('txMethod').value = defaults.method || 'pix';
      document.getElementById('txPaid').checked = defaults.nature !== 'fixa';
      document.getElementById('txShared').checked = true;
      delBtn.classList.add('hidden');
      updateTxModalFields();
    }

    openModal('txModal');
  }

  function openCardModal(editId = null) {
    document.getElementById('cardForm').reset();
    populateMemberSelect('cardOwner', true);
    const delBtn = document.getElementById('btnDeleteCard');
    if (editId) {
      const c = state.cards.find((x) => x.id === editId);
      if (!c) return;
      document.getElementById('cardModalTitle').textContent = 'Editar cartão';
      document.getElementById('cardId').value = c.id;
      document.getElementById('cardName').value = c.name;
      document.getElementById('cardOwner').value = c.owner;
      document.getElementById('cardLimit').value = c.limit;
      document.getElementById('cardCloseDay').value = c.closeDay;
      document.getElementById('cardDueDay').value = c.dueDay;
      delBtn.classList.remove('hidden');
    } else {
      document.getElementById('cardModalTitle').textContent = 'Novo cartão de crédito';
      document.getElementById('cardId').value = '';
      delBtn.classList.add('hidden');
    }
    openModal('cardModal');
  }

  function openGoalModal(editId = null) {
    document.getElementById('goalForm').reset();
    const delBtn = document.getElementById('btnDeleteGoal');
    if (editId) {
      const g = state.goals.find((x) => x.id === editId);
      if (!g) return;
      document.getElementById('goalModalTitle').textContent = 'Editar meta';
      document.getElementById('goalId').value = g.id;
      document.getElementById('goalName').value = g.name;
      document.getElementById('goalTarget').value = g.target;
      document.getElementById('goalDeadline').value = g.deadline || '';
      document.getElementById('goalType').value = g.type || 'meta';
      delBtn.classList.remove('hidden');
    } else {
      document.getElementById('goalModalTitle').textContent = 'Nova meta';
      document.getElementById('goalId').value = '';
      delBtn.classList.add('hidden');
    }
    openModal('goalModal');
  }

  function openContribModal(goalId, dir = 'add') {
    const g = state.goals.find((x) => x.id === goalId);
    if (!g) return;
    document.getElementById('contribForm').reset();
    populateMemberSelect('contribMember', true);
    document.getElementById('contribGoalId').value = goalId;
    document.getElementById('contribDirection').value = dir;
    document.getElementById('contribDate').value = getTodayISO();
    document.getElementById('contribModalTitle').textContent = dir === 'add' ? `Aportar em "${g.name}"` : `Resgatar de "${g.name}"`;
    document.getElementById('btnSaveContrib').textContent = dir === 'add' ? 'Registrar aporte' : 'Registrar resgate';
    openModal('contribModal');
  }

  function openSettingsModal() {
    document.getElementById('setHouseholdName').value = state.settings.householdName;
    document.getElementById('setMemberA').value = state.settings.memberA;
    document.getElementById('setMemberB').value = state.settings.memberB;
    document.getElementById('setSplitMode').value = state.settings.splitMode;
    document.getElementById('setCustomPctA').value = state.settings.customPctA ?? 50;
    document.getElementById('setEmergencyMonths').value = state.settings.emergencyMonths ?? 6;
    document.getElementById('setCustomPctWrap').classList.toggle('hidden', state.settings.splitMode !== 'personalizado');

    document.getElementById('supaUrl').value = syncConfig.url || '';
    document.getElementById('supaKey').value = syncConfig.key || '';
    document.getElementById('supaCode').value = syncConfig.code || '';

    openModal('settingsModal');
  }

  /* ---------------- Export / Import ---------------- */

  function downloadFile(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 100);
  }

  function exportJson() {
    downloadFile(JSON.stringify(state, null, 2), `lar-e-conta-backup-${getTodayISO()}.json`, 'application/json');
    toast('Backup JSON exportado!');
  }

  function exportCsv() {
    const header = ['Data', 'Tipo', 'Descrição', 'Categoria', 'Responsável', 'Natureza', 'Forma', 'Parcela', 'Status', 'Divisão Casa', 'Valor'];
    const rows = state.transactions
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((t) => [
        formatDateBR(t.date),
        t.type === 'receita' ? 'Entrada' : 'Saída',
        `"${String(t.description).replace(/"/g, '""')}"`,
        `"${String(t.category).replace(/"/g, '""')}"`,
        memberLabel(t.member),
        t.nature === 'fixa' ? 'Fixa' : 'Variável',
        methodLabel(t.method),
        t.installmentTotal > 1 ? `${t.installmentIndex}/${t.installmentTotal}` : '1/1',
        t.paid ? 'Pago/Recebido' : 'Pendente',
        t.shared !== false ? 'Sim' : 'Não',
        t.amount.toFixed(2).replace('.', ',')
      ].join(';'));
    const csv = '\uFEFF' + [header.join(';'), ...rows].join('\r\n');
    downloadFile(csv, `lar-e-conta-lancamentos-${getTodayISO()}.csv`, 'text/csv;charset=utf-8');
    toast('Planilha CSV exportada!');
  }

  /* ---------------- Global Event Wiring ---------------- */

  function bindGlobalEvents() {
    document.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentTab = btn.dataset.tab;
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    document.getElementById('btnPrevMonth').addEventListener('click', () => {
      currentMonth = shiftMonth(currentMonth, -1);
      render();
    });

    document.getElementById('btnNextMonth').addEventListener('click', () => {
      currentMonth = shiftMonth(currentMonth, 1);
      render();
    });

    document.getElementById('btnTogglePrivacy').addEventListener('click', () => {
      privacyHidden = !privacyHidden;
      updateHeaderBrand();
    });

    document.getElementById('btnToggleTheme').addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem(THEME_KEY, next);
    });

    document.getElementById('btnNewTx').addEventListener('click', () => openTxModal());
    document.getElementById('btnOpenSettingsSide').addEventListener('click', openSettingsModal);
    document.getElementById('btnOpenSettingsTop').addEventListener('click', openSettingsModal);

    document.getElementById('btnClearDemo').addEventListener('click', () => {
      if (confirm('Deseja apagar os dados de exemplo e começar com o app limpo?')) {
        state = createEmptyState();
        saveState();
        render();
        toast('App zerado! Agora é só registrar os seus dados.');
      }
    });

    document.getElementById('btnDismissDemo').addEventListener('click', () => {
      demoDismissed = true;
      updateHeaderBrand();
    });

    // Modal close buttons & backdrop click
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });
    document.querySelectorAll('.modal-backdrop').forEach((bg) => {
      bg.addEventListener('click', (e) => {
        if (e.target === bg) bg.classList.add('hidden');
      });
    });

    // Transaction type tabs
    document.getElementById('tabExpense').addEventListener('click', () => { activeTxType = 'despesa'; updateTxModalFields(); });
    document.getElementById('tabIncome').addEventListener('click', () => { activeTxType = 'receita'; updateTxModalFields(); });
    document.getElementById('txMethod').addEventListener('change', updateTxModalFields);
    document.getElementById('txInstallments').addEventListener('change', updateInstallmentHint);
    document.getElementById('txAmount').addEventListener('input', updateInstallmentHint);

    // Save transaction
    document.getElementById('txForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('txId').value;
      const desc = document.getElementById('txDesc').value.trim();
      const amount = Number(document.getElementById('txAmount').value);
      const date = document.getElementById('txDate').value;
      const category = document.getElementById('txCategory').value;
      const member = document.getElementById('txMember').value;
      const nature = activeTxType === 'despesa' ? document.getElementById('txNature').value : 'variavel';
      const method = document.getElementById('txMethod').value;
      const cardId = activeTxType === 'despesa' && method === 'cartao' ? (document.getElementById('txCardId').value || null) : null;
      const paid = document.getElementById('txPaid').checked;
      const shared = activeTxType === 'despesa' ? document.getElementById('txShared').checked : true;
      const installments = Number(document.getElementById('txInstallments').value) || 1;

      if (!desc || !(amount > 0) || !date) return;

      if (id) {
        const tx = state.transactions.find((t) => t.id === id);
        if (tx) {
          Object.assign(tx, { type: activeTxType, description: desc, amount, date, category, member, nature, method, cardId, paid, shared });
        }
        toast('Lançamento atualizado!');
      } else if (activeTxType === 'despesa' && method === 'cartao' && installments > 1) {
        const groupId = uid('grp');
        const perInstallment = Math.round((amount / installments) * 100) / 100;
        let sum = 0;
        for (let i = 0; i < installments; i++) {
          const val = i === installments - 1 ? Math.round((amount - sum) * 100) / 100 : perInstallment;
          sum += val;
          state.transactions.push({
            id: uid('tx'),
            groupId,
            type: 'despesa',
            description: desc,
            amount: val,
            date: addMonthsToDate(date, i),
            category,
            member,
            nature: 'variavel',
            method: 'cartao',
            cardId,
            installmentIndex: i + 1,
            installmentTotal: installments,
            paid: false,
            shared
          });
        }
        toast(`Compra parcelada em ${installments}x adicionada!`);
      } else {
        state.transactions.push({
          id: uid('tx'),
          groupId: null,
          type: activeTxType,
          description: desc,
          amount,
          date,
          category,
          member,
          nature,
          method,
          cardId,
          installmentIndex: 1,
          installmentTotal: 1,
          paid,
          shared
        });
        toast('Lançamento salvo!');
      }

      saveState();
      closeModal('txModal');
      currentMonth = date.slice(0, 7);
      render();
    });

    // Delete transaction
    document.getElementById('btnDeleteTx').addEventListener('click', () => {
      const id = document.getElementById('txId').value;
      const tx = state.transactions.find((t) => t.id === id);
      if (!tx) return;
      if (tx.groupId && tx.installmentTotal > 1) {
        const removeAll = confirm(`Esta é a parcela ${tx.installmentIndex}/${tx.installmentTotal}.\n\nOK = excluir TODAS as parcelas dessa compra.\nCancelar = excluir apenas esta parcela.`);
        if (removeAll) {
          state.transactions = state.transactions.filter((t) => t.groupId !== tx.groupId);
          toast('Todas as parcelas foram excluídas.');
        } else {
          state.transactions = state.transactions.filter((t) => t.id !== id);
          toast('Parcela excluída.');
        }
      } else if (confirm('Excluir este lançamento?')) {
        state.transactions = state.transactions.filter((t) => t.id !== id);
        toast('Lançamento excluído.');
      } else {
        return;
      }
      saveState();
      closeModal('txModal');
      render();
    });

    // Card form
    document.getElementById('cardForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('cardId').value;
      const payload = {
        name: document.getElementById('cardName').value.trim(),
        owner: document.getElementById('cardOwner').value,
        limit: Number(document.getElementById('cardLimit').value) || 0,
        closeDay: Number(document.getElementById('cardCloseDay').value) || 1,
        dueDay: Number(document.getElementById('cardDueDay').value) || 10
      };
      if (id) {
        const c = state.cards.find((x) => x.id === id);
        if (c) Object.assign(c, payload);
        toast('Cartão atualizado!');
      } else {
        state.cards.push({ id: uid('card'), ...payload });
        toast('Cartão adicionado!');
      }
      saveState();
      closeModal('cardModal');
      render();
    });

    document.getElementById('btnDeleteCard').addEventListener('click', () => {
      const id = document.getElementById('cardId').value;
      if (confirm('Excluir este cartão? Os lançamentos já feitos serão mantidos.')) {
        state.cards = state.cards.filter((c) => c.id !== id);
        saveState();
        closeModal('cardModal');
        render();
        toast('Cartão excluído.');
      }
    });

    // Goal form
    document.getElementById('goalForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('goalId').value;
      const payload = {
        name: document.getElementById('goalName').value.trim(),
        target: Number(document.getElementById('goalTarget').value) || 0,
        deadline: document.getElementById('goalDeadline').value || '',
        type: document.getElementById('goalType').value
      };
      if (id) {
        const g = state.goals.find((x) => x.id === id);
        if (g) Object.assign(g, payload);
        toast('Meta atualizada!');
      } else {
        state.goals.push({ id: uid('goal'), ...payload, contributions: [] });
        toast('Meta criada!');
      }
      saveState();
      closeModal('goalModal');
      render();
    });

    document.getElementById('btnDeleteGoal').addEventListener('click', () => {
      const id = document.getElementById('goalId').value;
      if (confirm('Excluir esta meta e seu histórico?')) {
        state.goals = state.goals.filter((g) => g.id !== id);
        saveState();
        closeModal('goalModal');
        render();
        toast('Meta excluída.');
      }
    });

    // Contribution form
    document.getElementById('contribForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const goalId = document.getElementById('contribGoalId').value;
      const dir = document.getElementById('contribDirection').value;
      const rawAmount = Number(document.getElementById('contribAmount').value);
      const member = document.getElementById('contribMember').value;
      const date = document.getElementById('contribDate').value;
      const note = document.getElementById('contribNote').value.trim();
      const g = state.goals.find((x) => x.id === goalId);
      if (!g || !(rawAmount > 0)) return;
      if (!Array.isArray(g.contributions)) g.contributions = [];
      g.contributions.push({
        id: uid('c'),
        amount: dir === 'withdraw' ? -rawAmount : rawAmount,
        member,
        date,
        note
      });
      saveState();
      closeModal('contribModal');
      render();
      toast(dir === 'withdraw' ? 'Resgate registrado!' : 'Aporte registrado!');
    });

    // Settings
    document.getElementById('setSplitMode').addEventListener('change', (e) => {
      document.getElementById('setCustomPctWrap').classList.toggle('hidden', e.target.value !== 'personalizado');
    });

    document.getElementById('settingsForm').addEventListener('submit', (e) => {
      e.preventDefault();
      state.settings.householdName = document.getElementById('setHouseholdName').value.trim() || 'Nossa Casa';
      state.settings.memberA = document.getElementById('setMemberA').value.trim() || 'Você';
      state.settings.memberB = document.getElementById('setMemberB').value.trim() || 'Esposa';
      state.settings.splitMode = document.getElementById('setSplitMode').value;
      state.settings.customPctA = Number(document.getElementById('setCustomPctA').value) || 50;
      state.settings.emergencyMonths = Math.max(1, Number(document.getElementById('setEmergencyMonths').value) || 6);
      saveState();
      render();
      toast('Preferências salvas!');
    });

    document.getElementById('btnExportJson').addEventListener('click', exportJson);
    document.getElementById('btnExportCsv').addEventListener('click', exportCsv);

    document.getElementById('inputImportJson').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (!parsed || !parsed.settings || !Array.isArray(parsed.transactions)) {
            throw new Error('Formato inválido');
          }
          state = parsed;
          saveState();
          closeModal('settingsModal');
          render();
          toast('Backup restaurado com sucesso!');
        } catch {
          toast('Arquivo JSON inválido.');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    document.getElementById('btnSaveSync').addEventListener('click', async () => {
      const url = document.getElementById('supaUrl').value.trim();
      const key = document.getElementById('supaKey').value.trim();
      const code = document.getElementById('supaCode').value.trim();
      if (!url || !key || code.length < 8) {
        toast('Preencha URL, Chave e um código com pelo menos 8 caracteres.');
        return;
      }
      syncConfig = { url, key, code };
      localStorage.setItem(SYNC_KEY, JSON.stringify(syncConfig));
      await pushToSupabase(false);
    });

    document.getElementById('btnPullSync').addEventListener('click', async () => {
      syncConfig = {
        url: document.getElementById('supaUrl').value.trim(),
        key: document.getElementById('supaKey').value.trim(),
        code: document.getElementById('supaCode').value.trim()
      };
      if (!isSyncConfigured()) {
        toast('Preencha URL, Chave e código da família primeiro.');
        return;
      }
      localStorage.setItem(SYNC_KEY, JSON.stringify(syncConfig));
      await pullFromSupabase(false);
    });

    document.getElementById('btnDisconnectSync').addEventListener('click', () => {
      syncConfig = { url: '', key: '', code: '' };
      localStorage.removeItem(SYNC_KEY);
      document.getElementById('supaUrl').value = '';
      document.getElementById('supaKey').value = '';
      document.getElementById('supaCode').value = '';
      updateSyncBadge('Salvo neste dispositivo', false);
      toast('Sincronização em nuvem desconectada.');
    });

    document.getElementById('btnLoadDemo').addEventListener('click', () => {
      if (confirm('Carregar dados de exemplo? Isso substituirá os dados atuais.')) {
        state = createDemoState();
        demoDismissed = false;
        saveState();
        closeModal('settingsModal');
        render();
        toast('Dados de exemplo carregados!');
      }
    });

    document.getElementById('btnResetAll').addEventListener('click', () => {
      if (confirm('Tem certeza que deseja zerar TODOS os dados? Recomenda-se exportar um backup antes.')) {
        state = createEmptyState();
        saveState();
        closeModal('settingsModal');
        render();
        toast('Todos os dados foram zerados.');
      }
    });
  }

  /* ---------------- Boot ---------------- */

  function init() {
    const savedTheme = localStorage.getItem(THEME_KEY);
    if (savedTheme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
    }

    state = loadState();
    bindGlobalEvents();
    render();

    if (isSyncConfigured()) {
      updateSyncBadge('Conectado à nuvem', true);
      pullFromSupabase(true);
    } else {
      updateSyncBadge('Salvo neste dispositivo', false);
    }

    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
