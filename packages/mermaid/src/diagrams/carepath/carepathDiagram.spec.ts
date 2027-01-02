import { describe, expect, it } from 'vitest';
import { diagram, createCarepathDiagram } from './carepathDiagram.js';
import { carepath } from './carepathDetector.js';
import { CarepathDb } from './carepathDb.js';

describe('Carepath production definition', () => {
  it('creates isolated matching database/parser pairs', async () => {
    const first = createCarepathDiagram();
    const second = createCarepathDiagram();
    expect(first.db).toBeInstanceOf(CarepathDb);
    expect(first.db).not.toBe(second.db);
    expect(first.parser.parser?.yy).toBe(first.db);
    expect(second.parser.parser?.yy).toBe(second.db);
    await first.parser.parse('carepath\nstep a "First"');
    await second.parser.parse('carepath\nstep b "Second"');
    expect((first.db as CarepathDb).getNodes()).toEqual([{ id: 'a', label: 'First' }]);
    expect((second.db as CarepathDb).getNodes()).toEqual([{ id: 'b', label: 'Second' }]);
    expect(diagram.renderer).toBe(first.renderer);
  });

  it('detects the exact first meaningful header and loads the native definition lazily', async () => {
    expect(carepath.detector('carepath-beta')).toBe(true);
    expect(carepath.detector('carepath-beta\nstep a "A"')).toBe(true);
    expect(carepath.detector('\n  %% comment\r\n carepath-beta\r\n')).toBe(true);
    expect(carepath.detector('%% first\r%% second\n\tcarepath-beta%% trailing')).toBe(true);
    expect(carepath.detector('carepath')).toBe(false);
    expect(carepath.detector('carepath\nstep a "A"')).toBe(false);
    expect(carepath.detector('carepathology')).toBe(false);
    expect(carepath.detector('carepath-beta2')).toBe(false);
    expect(carepath.detector('carepath-beta_extra')).toBe(false);
    expect(carepath.detector('carepath-beta:')).toBe(false);
    expect(carepath.detector('Carepath-beta')).toBe(false);
    expect(carepath.detector('step carepath "A"')).toBe(false);
    expect(carepath.detector('%% carepath-beta')).toBe(false);
    expect(carepath.detector('%% carepath-beta\r%% carepath-beta\n')).toBe(false);
    expect(carepath.detector('carepath:')).toBe(false);
    const loaded = await carepath.loader();
    expect(loaded.id).toBe('carepath');
    expect(loaded.diagram).toBe(diagram);
  });
});
