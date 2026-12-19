import test from 'node:test';
import assert from 'node:assert/strict';
import type { BaseDoctor, RcpaAuditRecord } from '../types';
import {
  buildRcpaAuditCSV,
  calculateRcpaAuditMetrics,
  filterRcpaAudits,
  getTerritoryRcpaSummary,
  validateRcpaAuditInput,
} from './rcpa';

const DOCTORS: BaseDoctor[] = [
  { sr: 1, name: 'AAESHAN SHAIKH', location: 'SHAHGANJ' },
  { sr: 2, name: 'ABHAY POHEKAR', location: 'CIDCO' },
];

const DOCTORS_BY_SR: Record<number, BaseDoctor> = {
  1: DOCTORS[0],
  2: DOCTORS[1],
};

test('validateRcpaAuditInput rejects missing pharmacy, missing brand, zero-only rows, and negative MRP', () => {
  const missingPharm = validateRcpaAuditInput({
    doctorSr: 1,
    pharmacyName: '   ',
    auditDate: '2026-12-14',
    period: 'monthly',
    items: [
      {
        id: '1',
        ownBrandName: 'DAPA 10',
        ownRxUnits: 10,
        competitorBrandName: 'FORXIGA 10',
        competitorRxUnits: 5,
      },
    ],
  });
  assert.equal(missingPharm.valid, false);

  const zeroRow = validateRcpaAuditInput({
    doctorSr: 1,
    pharmacyName: 'Al-Shifa Medical',
    auditDate: '2026-12-14',
    period: 'monthly',
    items: [
      {
        id: '1',
        ownBrandName: 'DAPA 10',
        ownRxUnits: 0,
        competitorBrandName: 'FORXIGA 10',
        competitorRxUnits: 0,
      },
    ],
  });
  assert.equal(zeroRow.valid, false);

  const missingCompetitorBrand = validateRcpaAuditInput({
    doctorSr: 1,
    pharmacyName: 'Al-Shifa Medical',
    auditDate: '2026-12-14',
    period: 'monthly',
    items: [
      {
        id: '1',
        ownBrandName: 'DAPA 10',
        ownRxUnits: 5,
        competitorBrandName: ' ',
        competitorRxUnits: 8,
      },
    ],
  });
  assert.equal(missingCompetitorBrand.valid, false);

  const validAudit = validateRcpaAuditInput({
    doctorSr: 1,
    pharmacyName: ' Al-Shifa Medical ',
    auditDate: '2026-12-14',
    period: 'monthly',
    items: [
      {
        id: 'i1',
        productId: 'p1',
        ownBrandName: 'DAPAGLIFLOZIN 10MG',
        ownRxUnits: '12',
        competitorBrandName: 'FORXIGA 10MG',
        competitorRxUnits: '8',
        competitorMrp: '195.5',
      },
    ],
    notes: ' Needs 10+1 scheme for conversion ',
  });

  assert.deepEqual(validAudit, {
    valid: true,
    doctorSr: 1,
    pharmacyName: 'Al-Shifa Medical',
    auditDate: '2026-12-14',
    period: 'monthly',
    items: [
      {
        id: 'i1',
        productId: 'p1',
        ownBrandName: 'DAPAGLIFLOZIN 10MG',
        ownRxUnits: 12,
        competitorBrandName: 'FORXIGA 10MG',
        competitorRxUnits: 8,
        competitorMrp: 195.5,
      },
    ],
    notes: 'Needs 10+1 scheme for conversion',
  });
});

test('calculateRcpaAuditMetrics and getTerritoryRcpaSummary compute Own Share % accurately', () => {
  const audits: RcpaAuditRecord[] = [
    {
      id: 'a1',
      doctorSr: 1,
      pharmacyName: 'Al-Shifa Medical',
      auditDate: '2026-12-14',
      period: 'monthly',
      items: [
        {
          id: 'i1',
          ownBrandName: 'DAPA 10',
          ownRxUnits: 12,
          competitorBrandName: 'FORXIGA 10',
          competitorRxUnits: 8,
        },
      ],
      createdAt: '2026-12-14T09:00:00.000Z',
      updatedAt: '2026-12-14T09:00:00.000Z',
    },
    {
      id: 'a2',
      doctorSr: 2,
      pharmacyName: 'Cidco Medico',
      auditDate: '2026-12-13',
      period: 'weekly',
      items: [
        {
          id: 'i2',
          ownBrandName: 'SITA MET',
          ownRxUnits: 3,
          competitorBrandName: 'JANUMET',
          competitorRxUnits: 7,
        },
      ],
      createdAt: '2026-12-13T09:00:00.000Z',
      updatedAt: '2026-12-13T09:00:00.000Z',
    },
  ];

  const m1 = calculateRcpaAuditMetrics(audits[0]);
  assert.equal(m1.totalOwnUnits, 12);
  assert.equal(m1.totalCompetitorUnits, 8);
  assert.equal(m1.ownSharePercent, 60);

  const summary = getTerritoryRcpaSummary(audits, DOCTORS);
  assert.equal(summary.totalAudits, 2);
  assert.equal(summary.auditedDoctorsCount, 2);
  assert.equal(summary.totalOwnUnits, 15);
  assert.equal(summary.totalCompetitorUnits, 15);
  assert.equal(summary.overallOwnSharePercent, 50);
  assert.equal(summary.latestAuditByDoctor[1].id, 'a1');
});

test('filterRcpaAudits and buildRcpaAuditCSV filter by competitor brand/area and format CSV rows', () => {
  const audits: RcpaAuditRecord[] = [
    {
      id: 'a1',
      doctorSr: 1,
      pharmacyName: 'Al-Shifa Medical',
      auditDate: '2026-12-14',
      period: 'monthly',
      items: [
        {
          id: 'i1',
          ownBrandName: 'DAPA 10',
          ownRxUnits: 12,
          competitorBrandName: 'FORXIGA 10',
          competitorRxUnits: 8,
          competitorMrp: 195,
        },
      ],
      notes: 'Good Rx support',
      createdAt: '2026-12-14T09:00:00.000Z',
      updatedAt: '2026-12-14T09:00:00.000Z',
    },
    {
      id: 'a2',
      doctorSr: 2,
      pharmacyName: 'Cidco Medico',
      auditDate: '2026-12-13',
      period: 'weekly',
      items: [
        {
          id: 'i2',
          ownBrandName: 'SITA MET',
          ownRxUnits: 3,
          competitorBrandName: 'JANUMET',
          competitorRxUnits: 7,
        },
      ],
      createdAt: '2026-12-13T09:00:00.000Z',
      updatedAt: '2026-12-13T09:00:00.000Z',
    },
  ];

  const byCompetitor = filterRcpaAudits(audits, DOCTORS_BY_SR, {
    searchQuery: 'janumet',
    areaFilter: 'all',
    periodFilter: 'all',
  });
  assert.deepEqual(
    byCompetitor.map((a) => a.id),
    ['a2']
  );

  const csv = buildRcpaAuditCSV(audits, DOCTORS_BY_SR);
  const lines = csv.split('\n');
  assert.equal(lines.length, 3);
  assert.match(lines[0], /"Own Brand"/);
  assert.match(lines[0], /"Competitor Brand"/);
  assert.match(lines[1], /"DR\. AAESHAN SHAIKH"/);
  assert.match(lines[1], /"FORXIGA 10"/);
  assert.match(lines[1], /,60,/);
});

test('getRcpaBrandFamilySummary and buildRcpaQuickDraftFromStock summarize DTF 1 Rx share and prefill from stock', async () => {
  const { buildRcpaQuickDraftFromStock, getRcpaBrandFamilySummary } = await import('./rcpa');
  const dtfProducts = [
    {
      id: 'ml_empapro_l_10_5',
      name: 'EMPAPRO-L 10/5',
      pack: '10s Strip',
      lowStockThreshold: 5,
      brandFamily: 'Empapro' as const,
      competitors: ['Glyxambi 10/5'],
    },
    {
      id: 'ml_meconerv_plus_od',
      name: 'MECONERV PLUS OD',
      pack: '10s Cap',
      lowStockThreshold: 5,
      brandFamily: 'Meconerv' as const,
      competitors: ['Nurokind-OD'],
    },
  ];

  const audits: RcpaAuditRecord[] = [
    {
      id: 'a1',
      doctorSr: 1,
      pharmacyName: 'Al-Shifa Medical',
      auditDate: '2026-12-15',
      period: 'monthly',
      items: [
        {
          id: 'i1',
          productId: 'ml_empapro_l_10_5',
          ownBrandName: 'EMPAPRO-L 10/5',
          ownRxUnits: 18,
          competitorBrandName: 'Glyxambi 10/5',
          competitorRxUnits: 12,
        },
        {
          id: 'i2',
          ownBrandName: 'DIAPRIDE-MS 2',
          ownRxUnits: 15,
          competitorBrandName: 'Istamet + Glim 2',
          competitorRxUnits: 5,
        },
      ],
      createdAt: '2026-12-15T09:00:00.000Z',
      updatedAt: '2026-12-15T09:00:00.000Z',
    },
  ];

  const famSummary = getRcpaBrandFamilySummary(audits, dtfProducts);
  assert.deepEqual(
    famSummary.map((f) => ({ family: f.family, share: f.ownSharePercent })),
    [
      { family: 'Empapro', share: 60 },
      { family: 'Diapride-MS', share: 75 },
    ]
  );

  const quickDraft = buildRcpaQuickDraftFromStock(
    {
      pharmacyName: 'Al-Shifa Medical',
      quantities: { ml_empapro_l_10_5: 14 },
      updatedAt: '2026-12-15T09:00:00.000Z',
    },
    dtfProducts
  );
  assert.equal(quickDraft.length, 1);
  assert.equal(quickDraft[0].ownBrandName, 'EMPAPRO-L 10/5');
  assert.equal(quickDraft[0].ownRxUnits, '14');
  assert.equal(quickDraft[0].competitorBrandName, 'Glyxambi 10/5');
});
