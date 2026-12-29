import OlFeature from 'ol/Feature';
import OlPoint from 'ol/geom/Point';
import OlStyleParser from './OlStyleParser';

describe('symbolizer visibility', () => {
  const parser = new OlStyleParser();
  const feature = new OlFeature(new OlPoint([0, 0]));

  it('omits symbolizers with visibility set to false', async () => {
    const style: any = {
      name: 's',
      rules: [
        {
          name: 'rule',
          symbolizers: [
            { kind: 'Mark', wellKnownName: 'circle', visibility: false },
            { kind: 'Mark', wellKnownName: 'square', color: '#ff0000' }
          ]
        }
      ]
    };
    style.rules.push({
      name: 'other',
      filter: ['==', 'kind', 'none'],
      symbolizers: [{ kind: 'Mark', wellKnownName: 'circle' }]
    });
    const fct: any = (await parser.writeStyle(style)).output;
    const out = fct(feature, 1);
    expect(out).toHaveLength(1);
    expect(out.every((s: any) => s !== null && s !== undefined)).toBe(true);
  });

  it('omits symbolizers whose visibility function evaluates to false', async () => {
    const style: any = {
      name: 's',
      rules: [
        {
          name: 'rule',
          symbolizers: [
            {
              kind: 'Mark',
              wellKnownName: 'circle',
              visibility: { name: 'property', args: ['visible'] }
            },
            { kind: 'Mark', wellKnownName: 'square', color: '#ff0000' }
          ]
        }
      ]
    };
    const f: any = new OlFeature(new OlPoint([0, 0]));
    f.set('visible', false);
    const fct: any = (await parser.writeStyle(style)).output;
    const out = fct(f, 1);
    expect(out.some((s: any) => s === null)).toBe(false);
    expect(out).toHaveLength(1);
  });

  it('keeps symbolizers whose visibility function evaluates to true', async () => {
    const style: any = {
      name: 's',
      rules: [
        {
          name: 'rule',
          symbolizers: [
            {
              kind: 'Mark',
              wellKnownName: 'circle',
              visibility: { name: 'property', args: ['visible'] }
            }
          ]
        }
      ]
    };
    const f: any = new OlFeature(new OlPoint([0, 0]));
    f.set('visible', true);
    const fct: any = (await parser.writeStyle(style)).output;
    const out = fct(f, 1);
    expect(out).toHaveLength(1);
    expect(out[0]).not.toBeNull();
  });
});
