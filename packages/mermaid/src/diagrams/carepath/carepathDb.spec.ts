import { describe, expect, it } from 'vitest';
import * as commonDb from '../common/commonDb.js';
import { CarepathDb } from './carepathDb.js';
import type { CarepathModel } from './carepathTypes.js';

const empty: CarepathModel = { nodes: [], edges: [], title: '', accTitle: '', accDescr: '' };

function example(): CarepathModel {
  return {
    nodes: [
      { id: '__proto__', label: 'Alpha 😀' },
      { id: 'constructor', label: 'Beta' },
    ],
    edges: [{ source: '__proto__', target: 'constructor', label: 'Next' }],
    title: 'Graph A',
    accTitle: 'Accessible A',
    accDescr: 'Description A',
  };
}

describe('Carepath instance-owned database', () => {
  it('starts empty and completely clears graph and metadata repeatedly', () => {
    const db = new CarepathDb();
    expect(db.snapshot()).toEqual(empty);
    db.replaceModel(example());
    expect(db.snapshot()).toEqual(example());
    db.clear();
    db.clear();
    expect(db.snapshot()).toEqual(empty);
  });

  it('keeps graph and every metadata field isolated from other and common DBs', () => {
    const first = new CarepathDb();
    const second = new CarepathDb();
    first.replaceModel(example());
    second.setDiagramTitle('Graph B');
    second.setAccTitle('Accessible B');
    second.setAccDescription('Description B');
    commonDb.setDiagramTitle('Common title');
    commonDb.setAccTitle('Common accessibility');
    commonDb.setAccDescription('Common description');
    try {
      expect(first.snapshot()).toEqual(example());
      expect(second.getDiagramTitle()).toBe('Graph B');
      expect(second.getAccTitle()).toBe('Accessible B');
      expect(second.getAccDescription()).toBe('Description B');
      second.clear();
      commonDb.clear();
      expect(first.snapshot()).toEqual(example());
      expect(second.snapshot()).toEqual(empty);
    } finally {
      commonDb.clear();
    }
  });

  it('keeps native accessibility whitespace normalisation with instance storage', () => {
    const db = new CarepathDb();
    db.setDiagramTitle('  Title');
    db.setAccTitle(' \t Accessible');
    db.setAccDescription('Description\n \t second line');
    expect(db.snapshot()).toEqual({
      ...empty,
      title: '  Title',
      accTitle: 'Accessible',
      accDescr: 'Description\nsecond line',
    });
    db.replaceModel({ ...example(), accTitle: '  A', accDescr: 'B\n  C' });
    expect(db.getAccTitle()).toBe('A');
    expect(db.getAccDescription()).toBe('B\nC');
  });

  it('detaches input models, snapshots and collection accessors', () => {
    const db = new CarepathDb();
    const supplied = example();
    db.replaceModel(supplied);
    supplied.nodes[0].label = 'Changed outside';
    supplied.edges[0].target = 'Changed outside';
    supplied.title = 'Changed outside';
    const snapshot = db.snapshot();
    snapshot.nodes[0].label = 'Changed snapshot';
    snapshot.edges.push({ source: 'outside', target: 'outside', label: 'Outside' });
    snapshot.accTitle = 'Changed snapshot';
    db.getNodes()[0].label = 'Changed accessor';
    db.getEdges()[0].label = 'Changed accessor';
    expect(db.snapshot()).toEqual(example());
  });
});
