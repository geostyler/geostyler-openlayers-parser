import { Style } from 'geostyler-style';

const getConcatAttributes: Style = {
  "name": "OL Style",
  "rules": [
    {
      "name": "OL Style Rule",
      "symbolizers": [
        {
          "kind": "Text",
          "label": "{{nomcarrout}}, {{id_vllrela}}",
          "color": "#0000ff",
          "haloColor": "#808080",
          "haloWidth": 2,
          "font": ["sans-serif"],
          "size": 12
        }
      ]
    }
  ]
};

export default getConcatAttributes;
