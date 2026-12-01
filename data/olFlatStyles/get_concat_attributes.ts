import { Rule } from 'ol/style/flat';


const ol_get_concat_attributes: Rule[] = [
  {
    "style": {
      "text-value": [
        "concat",
        ["get", "nomcarrout"],
        ", ",
        ["get", "id_vllrela"]
      ],

      "text-font": "12px sans-serif",
      "text-fill-color": "blue",
      "text-stroke-color": "gray",
      "text-stroke-width": 2
    }
  }
]

export default ol_get_concat_attributes;
