import { parseFont } from 'css-font-parser';

import {
  CapType,
  FillSymbolizer,
  Filter,
  IconSymbolizer,
  JoinType,
  LineSymbolizer,
  MarkSymbolizer,
  Operator,
  PointSymbolizer,
  ReadStyleResult,
  Rule,
  Style,
  StyleParser,
  StyleType,
  Symbolizer,
  TextSymbolizer,
  UnsupportedProperties,
  WriteStyleResult,
  isGeoStylerBooleanFunction,
  isGeoStylerFunction,
  isGeoStylerStringFunction,
  isIconSymbolizer,
  isMarkSymbolizer,
  isSprite
} from 'geostyler-style';

import OlImageState from 'ol/ImageState';
import OlGeomPoint from 'ol/geom/Point';

import OlStyle, { StyleFunction as OlStyleFunction, StyleLike as OlStyleLike} from 'ol/style/Style';
import OlStyleImage from 'ol/style/Image';
import OlStyleStroke from 'ol/style/Stroke';
import OlStyleText, { Options as OlStyleTextOptions }  from 'ol/style/Text';
import OlStyleCircle from 'ol/style/Circle';
import OlStyleFill from 'ol/style/Fill';
import OlStyleIcon, { Options as OlStyleIconOptions }  from 'ol/style/Icon';
import OlStyleRegularshape from 'ol/style/RegularShape';
import OlLineString from 'ol/geom/LineString';
import OlMultiLineString from 'ol/geom/MultiLineString';
import OlPolygon from 'ol/geom/Polygon';
import OlMultiPolygon from 'ol/geom/MultiPolygon';
import OlLinearRing from 'ol/geom/LinearRing';
import OlMultiPoint from 'ol/geom/MultiPoint';
import OlGeometryCollection from 'ol/geom/GeometryCollection';
import OlGeometry from 'ol/geom/Geometry';
import { METERS_PER_UNIT } from 'ol/proj/Units';
import OlFormatGeoJSON from 'ol/format/GeoJSON';

import OlStyleUtil, { DEGREES_TO_RADIANS } from './Util/OlStyleUtil';
import { cleanWellKnownName, getPointSvg, isPointDefinedAsSvg } from './Util/OlSvgPoints';
import { toContext } from 'ol/render';
import OlFeature from 'ol/Feature';
import { fillPatternSvg } from './Util/OlSvgPatterns';
import {
  drawSvgToCanvas,
  getDecodedSvg,
  getEncodedSvg,
  getSvgProperties,
  LINE_WELLKNOWNNAMES,
  NOFILL_WELLKNOWNNAMES
} from './Util/OlSvgUtil';
import OlGraphicStrokeUtil from './Util/OlGraphicStrokeUtil';
import type { OlRuntime } from './Util/OlRuntime';

export interface OlParserStyleFct {
  (feature?: any, resolution?: number): any;
  __geoStylerStyle: Style;
}

/**
 * Options for the OlStyleParser.
 */
export interface OlStyleParserOptions {
  /**
   * Maximum time in milliseconds to wait for a single image to load in
   * writeStyle. After that, the style is written without waiting further.
   */
  imageLoadTimeout?: number;
}

type SymbolizerKeyType = keyof UnsupportedProperties['Symbolizer'];

/**
 * This parser can be used with the GeoStyler.
 * It implements the GeoStyler-Style Parser interface to work with OpenLayers styles.
 *
 * @class OlStyleParser
 * @implements StyleParser
 */
export class OlStyleParser implements StyleParser<OlStyleLike> {

  /**
   * The name of the OlStyleParser.
   */
  public static title = 'OpenLayers Style Parser';

  unsupportedProperties: UnsupportedProperties = {
    Symbolizer: {
      MarkSymbolizer: {
        avoidEdges: 'none',
        blur: 'none',
        offsetAnchor: 'none',
        pitchAlignment: 'none',
        pitchScale: 'none'
      },
      FillSymbolizer: {
        antialias: 'none',
        opacity: {
          support: 'none',
          info: 'Use fillOpacity instead.'
        }
      },
      IconSymbolizer: {
        allowOverlap: 'none',
        anchor: 'none',
        avoidEdges: 'none',
        color: 'none',
        haloBlur: 'none',
        haloColor: 'none',
        haloWidth: 'none',
        keepUpright: 'none',
        offsetAnchor: 'none',
        size: {
          support: 'partial',
          info: 'Will set/get the height of the ol Icon. The width follows the image aspect ratio.'
        },
        optional: 'none',
        padding: 'none',
        pitchAlignment: 'none',
        rotationAlignment: 'none',
        textFit: 'none',
        textFitPadding: 'none'
      },
      LineSymbolizer: {
        blur: 'none',
        gapWidth: 'none',
        gradient: 'none',
        miterLimit: 'none',
        roundLimit: 'none',
        spacing: 'none',
        graphicFill: 'none',
        perpendicularOffset: 'none'
      },
      RasterSymbolizer: 'none',
      TextSymbolizer: {
        anchor: 'none',
        placement: {
          support:'partial',
          info: 'point and line supported. line-center will be mapped to line.'
        }
      }
    },
    Function: {
      double2bool: {
        support: 'none',
        info: 'Always returns false'
      },
      atan2: {
        support: 'none',
        info: 'Currently returns the first argument'
      },
      rint: {
        support: 'none',
        info: 'Currently returns the first argument'
      },
      numberFormat: {
        support: 'none',
        info: 'Currently returns the first argument'
      },
      strAbbreviate: {
        support: 'none',
        info: 'Currently returns the first argument'
      }
    }
  };

  title = 'OpenLayers Style Parser';
  olIconStyleCache: any = {};
  olRuntime: OlRuntime = {
    style: {
      Style: OlStyle,
      Image: OlStyleImage,
      Fill: OlStyleFill,
      Stroke: OlStyleStroke,
      Text: OlStyleText,
      Circle: OlStyleCircle,
      Icon: OlStyleIcon,
      Regularshape: OlStyleRegularshape,
    },
    geom: {
      LineString: OlLineString,
      MultiLineString: OlMultiLineString,
      Polygon: OlPolygon,
      MultiPolygon: OlMultiPolygon,
      Point: OlGeomPoint,
      LinearRing: OlLinearRing,
      MultiPoint: OlMultiPoint,
      GeometryCollection: OlGeometryCollection,
      Geometry: OlGeometry
    },
    Feature: OlFeature,
    ImageState: OlImageState,
    format: {
      GeoJSON: OlFormatGeoJSON
    }
  };
  olGraphicStrokeUtil: OlGraphicStrokeUtil;
  olStyleUtil: OlStyleUtil;

  /**
   * Maximum time in milliseconds to wait for a single image to load in
   * writeStyle. After that, the style is written without waiting further.
   */
  imageLoadTimeout = 3000;

  /**
  * @param ol An optional OpenLayers runtime, to use a specific ol instance.
  * @param options Optional parser options.
  */
  constructor(ol?: OlRuntime, options?: OlStyleParserOptions) {
    if (ol) {
      this.olRuntime = ol;
    }
    if (options?.imageLoadTimeout !== undefined) {
      this.imageLoadTimeout = options.imageLoadTimeout;
    }
    this.olGraphicStrokeUtil = new OlGraphicStrokeUtil(this.olRuntime);

    this.olStyleUtil = new OlStyleUtil({
      olRuntime: this.olRuntime
    });
  }

  isOlParserStyleFct = (x: any): x is OlParserStyleFct => {
    return typeof x === 'function';
  };

  /**
   * Get the GeoStyler-Style PointSymbolizer from an OpenLayers Style object.
   *
   * @param olStyle The OpenLayers Style object
   * @return The GeoStyler-Style PointSymbolizer
   */
  getPointSymbolizerFromOlStyle(olStyle: OlStyle): PointSymbolizer {
    let pointSymbolizer: PointSymbolizer;
    if (olStyle.getImage() instanceof this.olRuntime.style.Circle) {
      // circle
      const olCircleStyle: OlStyleCircle = olStyle.getImage() as OlStyleCircle;
      const olFillStyle = olCircleStyle.getFill();
      const olStrokeStyle = olCircleStyle.getStroke();
      const offset = olCircleStyle.getDisplacement() as [number, number];

      const circleSymbolizer: MarkSymbolizer = {
        kind: 'Mark',
        wellKnownName: 'circle',
        color: olFillStyle ? OlStyleUtil.getHexColor(olFillStyle.getColor() as string) : undefined,
        opacity: olCircleStyle.getOpacity() !== 1 ? olCircleStyle.getOpacity() : undefined,
        fillOpacity: olFillStyle ? OlStyleUtil.getOpacity(olFillStyle.getColor() as string) : undefined,
        radius: (olCircleStyle.getRadius() !== 0) ? olCircleStyle.getRadius() : 5,
        strokeColor: olStrokeStyle ? olStrokeStyle.getColor() as string : undefined,
        strokeOpacity: olStrokeStyle ? OlStyleUtil.getOpacity(olStrokeStyle.getColor() as string) : undefined,
        strokeWidth: olStrokeStyle ? olStrokeStyle.getWidth() : undefined,
        offset: offset[0] || offset[1] ? offset : undefined
      };
      pointSymbolizer = circleSymbolizer;
    } else if (olStyle.getImage() instanceof this.olRuntime.style.Regularshape) {
      const olRegularStyle: OlStyleRegularshape = olStyle.getImage() as OlStyleRegularshape;
      const olFillStyle = olRegularStyle.getFill();
      const olStrokeStyle = olRegularStyle.getStroke();
      const radius = olRegularStyle.getRadius();
      const radius2 = olRegularStyle.getRadius2();
      const points = olRegularStyle.getPoints();
      const angle = olRegularStyle.getAngle();
      const offset = olRegularStyle.getDisplacement() as [number, number];

      const markSymbolizer: MarkSymbolizer = {
        kind: 'Mark',
        color: olFillStyle ? OlStyleUtil.getHexColor(olFillStyle.getColor() as string) : undefined,
        opacity: olRegularStyle.getOpacity() !== 1 ? olRegularStyle.getOpacity() : undefined,
        fillOpacity: olFillStyle ? OlStyleUtil.getOpacity(olFillStyle.getColor() as string) : undefined,
        strokeColor: olStrokeStyle ? olStrokeStyle.getColor() as string : undefined,
        strokeOpacity: olStrokeStyle ? OlStyleUtil.getOpacity(olStrokeStyle.getColor() as string) : undefined,
        strokeWidth: olStrokeStyle ? olStrokeStyle.getWidth() : undefined,
        radius: (radius !== 0) ? radius : 5,
        // Rotation in openlayers is radians while we use degree
        rotate: olRegularStyle.getRotation() / DEGREES_TO_RADIANS,
        offset: offset[0] || offset[1] ? offset : undefined
      } as MarkSymbolizer;

      switch (points) {
        case 2:
          switch (angle) {
            case 0:
              markSymbolizer.wellKnownName = 'shape://vertline';
              break;
            case Math.PI / 2:
              markSymbolizer.wellKnownName = 'shape://horline';
              break;
            case Math.PI / 4:
              markSymbolizer.wellKnownName = 'shape://slash';
              break;
            case 2 * Math.PI - (Math.PI / 4):
              markSymbolizer.wellKnownName = 'shape://backslash';
              break;
            default:
              break;
          }
          break;
        case 3:
          switch (angle) {
            case 0:
              markSymbolizer.wellKnownName = 'triangle';
              break;
            case Math.PI / 2:
              markSymbolizer.wellKnownName = 'shape://carrow';
              break;
            default:
              break;
          }
          break;
        case 4:
          if (Number.isFinite(radius2)) {
            if (olRegularStyle.getAngle() === 0) {
              if (olRegularStyle.getRadius2() === 0) {
                markSymbolizer.wellKnownName = 'shape://plus';
              } else {
                markSymbolizer.wellKnownName = 'star_diamond';
              }
            } else {
              markSymbolizer.wellKnownName = 'x';
            }
          } else {
            if (olRegularStyle.getAngle() === 0) {
              markSymbolizer.wellKnownName = 'diamond';
            } else {
              markSymbolizer.wellKnownName = 'square';
            }
          }
          break;
        case 5:
          if (Number.isFinite(radius2)) {
            markSymbolizer.wellKnownName = 'star';
          } else {
            markSymbolizer.wellKnownName = 'pentagon';
          }
          break;
        case 6:
          markSymbolizer.wellKnownName = 'hexagon';
          break;
        case 8:
          markSymbolizer.wellKnownName = 'octagon';
          break;
        case 10:
          markSymbolizer.wellKnownName = 'decagon';
          break;
        default:
          throw new Error('Could not parse OlStyle.');
      }
      pointSymbolizer = markSymbolizer;
    } else if (olStyle.getText() instanceof this.olRuntime.style.Text) {
      const olTextStyle: OlStyleText = olStyle.getText() as OlStyleText;
      const olFillStyle = olTextStyle.getFill();
      const olStrokeStyle = olTextStyle.getStroke();
      const rotation = olTextStyle.getRotation();
      let char = olTextStyle.getText() || 'a';
      const font = olTextStyle.getFont() || '10px sans-serif';
      const fontName = OlStyleUtil.getFontNameFromOlFont(font);
      const radius = OlStyleUtil.getSizeFromOlFont(font);
      const offset = [olTextStyle.getOffsetX(), olTextStyle.getOffsetY()];

      if (Array.isArray(char)) {
        char = char[0];
      }

      pointSymbolizer = {
        kind: 'Mark',
        wellKnownName: `ttf://${fontName}#0x${char.charCodeAt(0).toString(16)}`,
        color: olFillStyle ? OlStyleUtil.getHexColor(olFillStyle.getColor() as string) : undefined,
        opacity: olFillStyle ? OlStyleUtil.getOpacity(olFillStyle.getColor() as string) : undefined,
        strokeColor: olStrokeStyle ? olStrokeStyle.getColor() as string : undefined,
        strokeOpacity: olStrokeStyle ? OlStyleUtil.getOpacity(olStrokeStyle.getColor() as string) : undefined,
        strokeWidth: olStrokeStyle ? olStrokeStyle.getWidth() : undefined,
        radius: (radius !== 0) ? radius : 5,
        // Rotation in openlayers is radians while we use degree
        rotate: rotation ? rotation / DEGREES_TO_RADIANS : 0,
        offset: offset[0] || offset[1] ? offset : undefined
      } as MarkSymbolizer;
    } else {
      // icon
      const olIconStyle = olStyle.getImage() as OlStyleIcon;
      const displacement = olIconStyle.getDisplacement() as [number, number];
      // In SE/SLD, size is the height of the graphic. This is calculated by ol,
      // so it may be undefined before the image has loaded.
      const size = olIconStyle.getHeight();
      const rotation = olIconStyle.getRotation() / DEGREES_TO_RADIANS;
      const opacity = olIconStyle.getOpacity();

      const iconSrc = olIconStyle.getSrc() as string;
      let svgString;
      if (iconSrc && iconSrc.startsWith('data:image/svg+xml')) {
        svgString = getDecodedSvg(iconSrc);
      } else if (iconSrc && iconSrc.trim().startsWith('<svg')) {
        svgString = iconSrc.trim();
      }

      if (svgString) {
        pointSymbolizer = {
          ...getSvgProperties(svgString),
          ...OlStyleUtil.checkOpacity(opacity) && { opacity },
          ...rotation && { rotate: rotation },
          ...(displacement[0] || displacement[1]) && { offset: displacement },
        } as MarkSymbolizer;
      } else {
        // initialOptions_ as fallback when image is not yet loaded
        const image = this.getImageFromIconStyle(olIconStyle);

        pointSymbolizer = {
          kind: 'Icon',
          image,
          size,
          ...OlStyleUtil.checkOpacity(opacity) && { opacity },
          ...rotation && { rotate: rotation },
          ...(displacement[0] || displacement[1]) && { offset: displacement },
        } as IconSymbolizer;
      }

    }
    return pointSymbolizer;
  }

  /**
   *
   * @param olIconStyle An ol style Icon representation
   * @returns A string or Sprite configuration
   */
  getImageFromIconStyle(olIconStyle: OlStyleIcon): IconSymbolizer['image'] {
    const size = olIconStyle.getSize();
    if (Array.isArray(size)) {
      // TODO: create getters (and setters?) in openlayers
      // @ts-expect-error offset_ is private
      const position = olIconStyle.offset_ as [number, number];
      // @ts-expect-error offsetOrigin_ is private
      const offsetOrigin = olIconStyle.offsetOrigin_ as string;
      if (offsetOrigin && offsetOrigin !== 'top-left') {
        throw new Error(`Offset origin ${offsetOrigin} not supported`);
      }

      return {
        source: olIconStyle.getSrc()!,
        position,
        size: size as [number, number]
      };
    } else {
      return olIconStyle.getSrc() ? olIconStyle.getSrc() : undefined;
    }

  }

  /**
   * Get the GeoStyler-Style LineSymbolizer from an OpenLayers Style object.
   *
   * @param olStyle The OpenLayers Style object
   * @return The GeoStyler-Style LineSymbolizer
   */
  getLineSymbolizerFromOlStyle(olStyle: OlStyle): LineSymbolizer {
    const olStrokeStyle = olStyle.getStroke();
    // getLineDash returns null not undefined. So we have to double check
    const dashArray = olStrokeStyle ? olStrokeStyle.getLineDash() : undefined;

    return {
      kind: 'Line',
      color: olStrokeStyle ? OlStyleUtil.getHexColor(olStrokeStyle.getColor() as string) as string : undefined,
      opacity: olStrokeStyle ? OlStyleUtil.getOpacity(olStrokeStyle.getColor() as string) : undefined,
      width: olStrokeStyle ? olStrokeStyle.getWidth() : undefined,
      cap: olStrokeStyle ? olStrokeStyle.getLineCap() as LineSymbolizer['cap'] : 'butt',
      join: olStrokeStyle ? olStrokeStyle.getLineJoin() as LineSymbolizer['join'] : 'miter',
      dasharray: dashArray ? dashArray : undefined,
      dashOffset: olStrokeStyle ? olStrokeStyle.getLineDashOffset() : undefined
    };
  }

  /**
   * Get the GeoStyler-Style FillSymbolizer from an OpenLayers Style object.
   *
   * PolygonSymbolizer Stroke is just partially supported.
   *
   * @param olStyle The OpenLayers Style object
   * @return The GeoStyler-Style FillSymbolizer
   */
  getFillSymbolizerFromOlStyle(olStyle: OlStyle): FillSymbolizer {
    const olFillStyle = olStyle.getFill();
    const olStrokeStyle = olStyle.getStroke();
    // getLineDash returns null not undefined. So we have to double check
    const outlineDashArray = olStrokeStyle ? olStrokeStyle.getLineDash() : undefined;

    const symbolizer: FillSymbolizer = {
      kind: 'Fill'
    };

    if (olFillStyle) {
      symbolizer.color = OlStyleUtil.getHexColor(olFillStyle.getColor() as string);
    }
    if (olFillStyle) {
      symbolizer.fillOpacity = OlStyleUtil.getOpacity(olFillStyle.getColor() as string);
    }
    if (olStrokeStyle) {
      symbolizer.outlineColor = OlStyleUtil.getHexColor(olStrokeStyle.getColor() as string);
    }
    if (outlineDashArray) {
      symbolizer.outlineDasharray = outlineDashArray;
    }
    if (olStrokeStyle) {
      symbolizer.outlineOpacity = OlStyleUtil.getOpacity(olStrokeStyle.getColor() as string);
    }
    if (olStrokeStyle && olStrokeStyle.getWidth()) {
      symbolizer.outlineWidth = olStrokeStyle.getWidth();
    }
    return symbolizer;

  }

  /**
   * Get the GeoStyler-Style TextSymbolizer from an OpenLayers Style object.
   *
   *
   * @param olStyle The OpenLayers Style object
   * @return The GeoStyler-Style TextSymbolizer
   */
  getTextSymbolizerFromOlStyle(olStyle: OlStyle): TextSymbolizer {
    const olTextStyle = olStyle.getText();
    if (!olTextStyle) {
      throw new Error('Could not get text from olStyle.');
    }
    const olFillStyle = olTextStyle.getFill();
    const olStrokeStyle = olTextStyle.getStroke();
    const offsetX = olTextStyle.getOffsetX();
    const offsetY = olTextStyle.getOffsetY();
    const font = olTextStyle.getFont();
    const rotation = olTextStyle.getRotation();
    const allowOverlap = olTextStyle.getOverflow() ? olTextStyle.getOverflow() : undefined;
    const placement = olTextStyle.getPlacement();
    const repeat = olTextStyle.getRepeat();
    const text = olTextStyle.getText();
    const label = Array.isArray(text) ? text[0] : text;
    let fontSize = Infinity;
    let fontFamily: string[]|undefined = undefined;
    let fontWeight: 'normal' | 'bold' | undefined = undefined;
    let fontStyle: 'normal' | 'italic' | 'oblique' | undefined = undefined;
    if (font) {
      const fontObj = parseFont(font);
      if (fontObj['font-weight']) {
        fontWeight = fontObj['font-weight'];
      }
      if (fontObj['font-size']) {
        fontSize = parseInt(fontObj['font-size'], 10);
      }
      if (fontObj['font-family']) {
        const fontFamilies = fontObj['font-family'];
        fontFamily = fontFamilies?.map((f: string) => f.includes(' ') ? '"' + f + '"' : f);
      }
      if (fontObj['font-style']) {
        fontStyle = fontObj['font-style'];
      }
    }

    return {
      kind: 'Text',
      label,
      placement,
      repeat,
      allowOverlap,
      color: olFillStyle ? OlStyleUtil.getHexColor(olFillStyle.getColor() as string) : undefined,
      size: isFinite(fontSize) ? fontSize : undefined,
      font: fontFamily,
      fontWeight: fontWeight || undefined,
      fontStyle: fontStyle || undefined,
      offset: (offsetX !== undefined) && (offsetY !== undefined) ? [offsetX, offsetY] : [0, 0],
      haloColor: olStrokeStyle && olStrokeStyle.getColor() ?
        OlStyleUtil.getHexColor(olStrokeStyle.getColor() as string) : undefined,
      haloWidth: olStrokeStyle ? olStrokeStyle.getWidth() : undefined,
      rotate: (rotation !== undefined) ? rotation / DEGREES_TO_RADIANS : undefined
    };
  }

  /**
   * Get the GeoStyler-Style Symbolizer from an OpenLayers Style object.
   *
   * @param olStyles The OpenLayers Style object
   * @return The GeoStyler-Style Symbolizer array
   */
  getSymbolizersFromOlStyle(olStyles: OlStyle[]): Symbolizer[] {
    const symbolizers: Symbolizer[] = [];
    olStyles.forEach(olStyle => {
      let symbolizer: Symbolizer;
      const styleType: StyleType = this.getStyleTypeFromOlStyle(olStyle);
      switch (styleType) {
        case 'Point':
          if (olStyle.getText() && !OlStyleUtil.getIsMarkSymbolizerFont((olStyle as any).getText().getFont())) {
            symbolizer = this.getTextSymbolizerFromOlStyle(olStyle);
          } else {
            symbolizer = this.getPointSymbolizerFromOlStyle(olStyle);
          }
          break;
        case 'Line':
          symbolizer = this.getLineSymbolizerFromOlStyle(olStyle);
          break;
        case 'Fill':
          symbolizer = this.getFillSymbolizerFromOlStyle(olStyle);
          break;
        default:
          throw new Error('Failed to parse SymbolizerKind from OpenLayers Style');
      }
      symbolizers.push(symbolizer);
    });

    return symbolizers;
  }

  /**
   * Get the GeoStyler-Style Rule from an OpenLayers Style object.
   *
   * @param olStyles The OpenLayers Style object
   * @return The GeoStyler-Style Rule
   */
  getRuleFromOlStyle(olStyles: OlStyle | OlStyle[]): Rule {
    let symbolizers: Symbolizer[];
    const name = 'OL Style Rule 0';

    if (Array.isArray(olStyles)) {
      symbolizers = this.getSymbolizersFromOlStyle(olStyles);
    } else {
      symbolizers = this.getSymbolizersFromOlStyle([olStyles]);
    }

    return {
      name, symbolizers
    };
  }

  /**
   * Get the GeoStyler-Style Symbolizer from an OpenLayers Style object.
   *
   * @param olStyle The OpenLayers Style object
   * @return The GeoStyler-Style Symbolizer
   */
  getStyleTypeFromOlStyle(olStyle: OlStyle): StyleType {
    let styleType: StyleType;

    if (olStyle.getImage() instanceof this.olRuntime.style.Image) {
      styleType = 'Point';
    } else if (olStyle.getText() instanceof this.olRuntime.style.Text) {
      styleType = 'Point';
    } else if (olStyle.getFill() instanceof this.olRuntime.style.Fill) {
      styleType = 'Fill';
    } else if (olStyle.getStroke() && !olStyle.getFill()) {
      styleType = 'Line';
    } else {
      throw new Error('StyleType could not be detected');
    }

    return styleType;
  }

  /**
   * Get the GeoStyler-Style Style from an OpenLayers Style object.
   *
   * @param olStyle The OpenLayers Style object
   * @return The GeoStyler-Style Style
   */
  olStyleToGeoStylerStyle(olStyle: OlStyle | OlStyle[]): Style {
    const name = 'OL Style';
    const rule = this.getRuleFromOlStyle(olStyle);
    return {
      name,
      rules: [rule]
    };
  }

  /**
   * The readStyle implementation of the GeoStyler-Style StyleParser interface.
   * It reads an OpenLayers Style, an array of OpenLayers Styles or an olParserStyleFct and returns a Promise.
   *
   * The Promise itself resolves with a GeoStyler-Style Style.
   *
   * @param olStyle The style to be parsed
   * @return The Promise resolving with the GeoStyler-Style Style
   */
  readStyle(olStyle: OlStyleLike): Promise<ReadStyleResult> {
    return new Promise<ReadStyleResult>((resolve) => {
      try {
        if (this.isOlParserStyleFct(olStyle)) {
          resolve({
            output: olStyle.__geoStylerStyle
          });
        } else {
          olStyle = olStyle as OlStyle | OlStyle[];
          const geoStylerStyle: Style = this.olStyleToGeoStylerStyle(olStyle);
          const unsupportedProperties = this.checkForUnsupportedProperties(geoStylerStyle);
          resolve({
            output: geoStylerStyle,
            unsupportedProperties
          });
        }
      } catch (error) {
        resolve({
          errors: [error]
        });
      }
    });
  }

  /**
   * The writeStyle implementation of the GeoStyler-Style StyleParser interface.
   * It reads a GeoStyler-Style Style and returns a Promise.
   * The Promise itself resolves one of three types
   *
   * 1. OlStyle if input Style consists of
   *    one rule with one symbolizer, no filter, no scaleDenominator, no TextSymbolizer
   * 2. OlStyle[] if input Style consists of
   *    one rule with multiple symbolizers, no filter, no scaleDenominator, no TextSymbolizer
   * 3. OlParserStyleFct for everything else
   *
   * All static icon images (points, graphicFill and graphicStroke) are loaded
   * before the style is written, so patterns depending on loaded images
   * can be created.
   *
   * @param geoStylerStyle A GeoStyler-Style Style.
   * @return The Promise resolving with one of above mentioned style types.
   */
  async writeStyle(geoStylerStyle: Style): Promise<WriteStyleResult<OlStyle | OlStyle[] | OlParserStyleFct>> {
    const clonedStyle = structuredClone(geoStylerStyle);
    const unsupportedProperties = this.checkForUnsupportedProperties(clonedStyle);
    try {
      await this.preloadImages(clonedStyle);
      const olStyle = this.getOlStyleTypeFromGeoStylerStyle(clonedStyle);
      return {
        output: olStyle,
        unsupportedProperties,
        warnings: unsupportedProperties && ['Your style contains unsupportedProperties!']
      };
    } catch (error) {
      return {
        errors: [error as Error]
      };
    }
  }

  /**
   * Collects the sources of all static icon images in a style (point icons,
   * graphicFill and graphicStroke) and loads them into the OpenLayers icon cache.
   *
   * Images whose source depends on the feature (placeholders or functions)
   * cannot be known in advance and are skipped.
   *
   * @param geoStylerStyle A GeoStyler-Style Style.
   */
  async preloadImages(geoStylerStyle: Style): Promise<void> {
    const srcs = new Set<string>();
    const collect = (symbolizer?: Symbolizer) => {
      if (!symbolizer || !isIconSymbolizer(symbolizer)) {
        return;
      }
      const src = isSprite(symbolizer.image) ? symbolizer.image.source : symbolizer.image;
      if (typeof src === 'string' && src !== '' && !src.includes('{{')) {
        srcs.add(src);
      }
    };
    geoStylerStyle.rules.forEach(rule => {
      rule.symbolizers.forEach(symbolizer => {
        collect(symbolizer);
        if (symbolizer.kind === 'Fill' || symbolizer.kind === 'Line') {
          collect(symbolizer.graphicFill);
        }
        if (symbolizer.kind === 'Line') {
          collect(symbolizer.graphicStroke);
        }
      });
    });
    await Promise.all([...srcs].map(src => this.preloadIcon(src)));
  }

  /**
   * Loads a single image into the OpenLayers icon cache.
   *
   * Resolves once the image has loaded, failed to load, or after
   * imageLoadTimeout, so a broken or slow image never blocks writeStyle.
   *
   * @param src The image source.
   */
  preloadIcon(src: string): Promise<void> {
    const ImageState = this.olRuntime.ImageState;
    // OpenLayers caches icon images by src + color
    const icon = new this.olRuntime.style.Icon({
      src,
      crossOrigin: 'anonymous'
    });
    const isSettled = () => {
      const state = icon.getImageState();
      return state === ImageState.LOADED || state === ImageState.ERROR;
    };
    if (isSettled()) {
      return Promise.resolve();
    }
    return new Promise<void>(resolve => {
      const onChange = () => {
        if (isSettled()) {
          finish();
        }
      };
      const finish = () => {
        clearTimeout(timeoutId);
        icon.unlistenImageChange(onChange);
        resolve();
      };
      icon.listenImageChange(onChange);
      const timeoutId = setTimeout(finish, this.imageLoadTimeout);
      icon.load();
    });
  }

  checkForUnsupportedProperties(geoStylerStyle: Style): UnsupportedProperties | undefined {
    const capitalizeFirstLetter = (a: string) => a[0].toUpperCase() + a.slice(1);
    const unsupportedProperties: UnsupportedProperties = {};
    geoStylerStyle.rules.forEach(rule => {
      // ScaleDenominator and Filters are completly supported so we just check for symbolizers
      rule.symbolizers.forEach(symbolizer => {
        const key = capitalizeFirstLetter(`${symbolizer.kind}Symbolizer`);
        const value = this.unsupportedProperties?.Symbolizer?.[key as SymbolizerKeyType];
        if (value) {
          if (typeof value === 'string') {
            if (!unsupportedProperties.Symbolizer) {
              unsupportedProperties.Symbolizer = {};
            }
            unsupportedProperties.Symbolizer[key as SymbolizerKeyType] = value;
          } else {
            Object.keys(symbolizer).forEach(property => {
              if (value[property]) {
                if (!unsupportedProperties.Symbolizer) {
                  unsupportedProperties.Symbolizer = {};
                }
                if (!unsupportedProperties.Symbolizer[key as SymbolizerKeyType]) {
                  (unsupportedProperties.Symbolizer as any)[key] = {};
                }
                unsupportedProperties.Symbolizer[key as SymbolizerKeyType][property] = value[property];
              }
            });
          }
        }
      });
    });
    if (Object.keys(unsupportedProperties).length > 0) {
      return unsupportedProperties;
    }
    return undefined;
  }

  /**
   * Decides which OlStyleType should be returned depending on given geoStylerStyle.
   * Three OlStyleTypes are possible:
   *
   * 1. OlStyle if input Style consists of
   *    one rule with one symbolizer, no filter, no scaleDenominator, no TextSymbolizer
   * 2. OlStyle[] if input Style consists of
   *    one rule with multiple symbolizers, no filter, no scaleDenominator, no TextSymbolizer
   * 3. OlParserStyleFct for everything else
   *
   * @param geoStylerStyle A GeoStyler-Style Style
   */
  getOlStyleTypeFromGeoStylerStyle(geoStylerStyle: Style): OlStyle | OlStyle[] | OlParserStyleFct {
    const rules = geoStylerStyle.rules;
    const nrRules = rules.length;
    if (nrRules === 1) {
      const hasFilter = geoStylerStyle?.rules?.[0]?.filter !== undefined ? true : false;
      const hasMinScale = geoStylerStyle?.rules?.[0]?.scaleDenominator?.min !== undefined ? true : false;
      const hasMaxScale = geoStylerStyle?.rules?.[0]?.scaleDenominator?.max !== undefined ? true : false;
      const hasScaleDenominator = hasMinScale || hasMaxScale ? true : false;
      const hasFunctions = OlStyleUtil.containsGeoStylerFunctions(geoStylerStyle);
      const hasGraphicStroke = OlGraphicStrokeUtil.containsGraphicStroke(geoStylerStyle);

      const nrSymbolizers = geoStylerStyle.rules[0].symbolizers.length;
      const hasTextSymbolizer = rules[0].symbolizers.some((symbolizer: Symbolizer) => {
        return symbolizer.kind === 'Text';
      });
      const hasDynamicIconSymbolizer = rules[0].symbolizers.some((symbolizer: Symbolizer) => {
        return symbolizer.kind === 'Icon' && typeof(symbolizer.image) === 'string' && symbolizer.image.includes('{{');
      });
      if (
        !hasFilter
        && !hasScaleDenominator
        && !hasTextSymbolizer
        && !hasDynamicIconSymbolizer
        && !hasFunctions
        && !hasGraphicStroke
      ) {
        if (nrSymbolizers === 1) {
          return this.geoStylerStyleToOlStyle(geoStylerStyle);
        } else {
          return this.geoStylerStyleToOlStyleArray(geoStylerStyle);
        }
      } else {
        return this.geoStylerStyleToOlParserStyleFct(geoStylerStyle);
      }
    } else {
      return this.geoStylerStyleToOlParserStyleFct(geoStylerStyle);
    }
  }

  /**
   * Parses the first symbolizer of the first rule of a GeoStyler-Style Style.
   *
   * @param geoStylerStyle GeoStyler-Style Style
   * @return An OpenLayers Style Object
   */
  geoStylerStyleToOlStyle(geoStylerStyle: Style): OlStyle {
    const rule = geoStylerStyle.rules[0];
    const symbolizer = rule.symbolizers[0];
    const olSymbolizer = this.getOlSymbolizerFromSymbolizer(symbolizer);
    return olSymbolizer;
  }

  /**
   * Parses all symbolizers of the first rule of a GeoStyler-Style Style.
   *
   * @param geoStylerStyle GeoStyler-Style Style
   * @return An array of OpenLayers Style Objects
   */
  geoStylerStyleToOlStyleArray(geoStylerStyle: Style): OlStyle[] {
    const rule = geoStylerStyle.rules[0];
    const olStyles: any[] = [];
    rule.symbolizers.forEach((symbolizer: Symbolizer) => {
      const olSymbolizer: any = this.getOlSymbolizerFromSymbolizer(symbolizer);
      olStyles.push(olSymbolizer);
    });
    return olStyles;
  }

  /**
   * Get the OpenLayers Style object from an GeoStyler-Style Style
   *
   * @param geoStylerStyle A GeoStyler-Style Style.
   * @return An OlParserStyleFct
   */
  geoStylerStyleToOlParserStyleFct(geoStylerStyle: Style): OlParserStyleFct {
    const rules = structuredClone(geoStylerStyle.rules);
    const olStyle = (feature: any, resolution: number): any[] => {
      let alreadyMatchedByRule = false;
      const styles: any[] = [];

      // calculate scale for resolution (from ol-util MapUtil)
      const dpi = 25.4 / 0.28;
      const mpu = METERS_PER_UNIT.m;
      const inchesPerMeter = 39.37;
      const scale = resolution * mpu * inchesPerMeter * dpi;

      rules.forEach((rule: Rule) => {
        // handling scale denominator
        let minScale = rule?.scaleDenominator?.min;
        let maxScale = rule?.scaleDenominator?.max;
        let isWithinScale = true;
        if (minScale || maxScale) {
          minScale = isGeoStylerFunction(minScale)
            ? this.olStyleUtil.evaluateFunction(minScale, feature) as number
            : minScale;
          maxScale = isGeoStylerFunction(maxScale)
            ? this.olStyleUtil.evaluateFunction(maxScale, feature) as number
            : maxScale;
          if (minScale && scale < minScale) {
            isWithinScale = false;
          }
          if (maxScale && scale >= maxScale) {
            isWithinScale = false;
          }
        }

        // handling filter
        let matchesFilter = false;
        if (!rule.filter) {
          matchesFilter = true;
        } else {
          try {
            matchesFilter = this.geoStylerFilterToOlParserFilter(feature, rule.filter);
          } catch {
            matchesFilter = false;
          }
        }
        if (isWithinScale && matchesFilter) {
          // elseRule only applies to features that were not matched by previous rules
          if (rule.elseRule && alreadyMatchedByRule) {
            return;
          }
          alreadyMatchedByRule = true;

          rule.symbolizers.forEach((symb: Symbolizer) => {
            // A hidden symbolizer must not produce a style. Pushing `null` here
            // leaves null entries in the style array, which OpenLayers cannot render.
            if (symb.visibility === false) {
              return;
            }

            if (isGeoStylerBooleanFunction(symb.visibility)) {
              const visibility = this.olStyleUtil.evaluateFunction(symb.visibility, feature) as boolean;
              if (!visibility) {
                return;
              }
            }

            const olSymbolizer: any = this.getOlSymbolizerFromSymbolizer(symb, feature, resolution);
            // either an OlStyle, OlStyle[] or an ol.StyleFunction. OpenLayers only accepts an array
            // of OlStyles, not ol.StyleFunctions.
            // So we have to check it and in case of an ol.StyleFunction call that function
            // and add the returned style to const styles.
            if (typeof olSymbolizer === 'function') {
              const styleFromFct: any = olSymbolizer(feature, resolution);
              styles.push(styleFromFct);
            } else if (Array.isArray(olSymbolizer)) {
              olSymbolizer.forEach((s) => {
                if (typeof s === 'function') {
                  const styleFromFct: any = s(feature, resolution);
                  styles.push(styleFromFct);
                } else {
                  styles.push(s);
                }
              });
            } else {
              styles.push(olSymbolizer);
            }
          });
        }
      });
      return styles;
    };
    const olStyleFct: OlParserStyleFct = olStyle as OlParserStyleFct;
    olStyleFct.__geoStylerStyle = geoStylerStyle;
    return olStyleFct;
  }

  /**
   * Checks if a feature matches given filter expression(s)
   * @param feature ol.Feature
   * @param filter Filter
   * @return boolean true if feature matches filter expression
   */
  geoStylerFilterToOlParserFilter(feature: any, filter: Filter): boolean {
    const operatorMapping: any = {
      '&&': true,
      '||': true,
      '!': true
    };

    let matchesFilter = true;
    if (isGeoStylerBooleanFunction(filter)) {
      return this.olStyleUtil.evaluateBooleanFunction(filter, feature);
    }
    if (filter === true || filter === false) {
      return filter;
    }
    const operator: Operator = filter[0];
    let isNestedFilter = false;
    if (operatorMapping[operator]) {
      isNestedFilter = true;
    }
    try {
      if (isNestedFilter) {
        let intermediate: boolean;
        let restFilter: any;
        switch (filter[0]) {
          case '&&':
            intermediate = true;
            restFilter = filter.slice(1);
            restFilter.forEach((f: Filter) => {
              if (!this.geoStylerFilterToOlParserFilter(feature, f)) {
                intermediate = false;
              }
            });
            matchesFilter = intermediate;
            break;
          case '||':
            intermediate = false;
            restFilter = filter.slice(1);
            restFilter.forEach((f: Filter) => {
              if (this.geoStylerFilterToOlParserFilter(feature, f)) {
                intermediate = true;
              }
            });
            matchesFilter = intermediate;
            break;
          case '!':
            matchesFilter = !this.geoStylerFilterToOlParserFilter(feature, filter[1]);
            break;
          default:
            throw new Error('Cannot parse Filter. Unknown combination or negation operator.');
        }
      } else {
        let arg1: any;
        if (isGeoStylerFunction(filter[1])) {
          arg1 = this.olStyleUtil.evaluateFunction(filter[1], feature);
        } else {
          arg1 = feature.get(filter[1]);
        }
        let arg2: any;
        if (isGeoStylerFunction(filter[2])) {
          arg2 = this.olStyleUtil.evaluateFunction(filter[2], feature);
        } else {
          arg2 = filter[2];
        }
        switch (filter[0]) {
          case '==':
            matchesFilter = ('' + arg1) === ('' + arg2);
            break;
          case '*=':
            // inspired by
            // https://developer.mozilla.org/de/docs/Web/JavaScript/Reference/Global_Objects/String/includes#Polyfill
            if (typeof arg2 === 'string' && typeof arg1 === 'string') {
              if (arg2.length > arg1.length) {
                matchesFilter = false;
              } else {
                matchesFilter = arg1.indexOf(arg2) !== -1;
              }
            }
            break;
          case '!=':
            matchesFilter = ('' + arg1) !== ('' + arg2);
            break;
          case '<':
            matchesFilter = Number(arg1) < Number(arg2);
            break;
          case '<=':
            matchesFilter = Number(arg1) <= Number(arg2);
            break;
          case '>':
            matchesFilter = Number(arg1) > Number(arg2);
            break;
          case '>=':
            matchesFilter = Number(arg1) >= Number(arg2);
            break;
          default:
            throw new Error('Cannot parse Filter. Unknown comparison operator.');
        }
      }
    } catch {
      throw new Error('Cannot parse Filter. Invalid structure.');
    }
    return matchesFilter;
  }

  /**
   * Get the OpenLayers Style object or an OL StyleFunction from an
   * GeoStyler-Style Symbolizer.
   *
   * @param symbolizer A GeoStyler-Style Symbolizer.
   * @return The OpenLayers Style object or a StyleFunction
   */
  getOlSymbolizerFromSymbolizer(symbolizer: Symbolizer, feature?: OlFeature, resolution?: number): OlStyle {
    let olSymbolizer: any;
    symbolizer = structuredClone(symbolizer);

    switch (symbolizer.kind) {
      case 'Mark':
        olSymbolizer = this.getOlPointSymbolizerFromMarkSymbolizer(symbolizer, feature);
        break;
      case 'Icon':
        olSymbolizer = this.getOlIconSymbolizerFromIconSymbolizer(symbolizer, feature);
        break;
      case 'Text':
        olSymbolizer = this.getOlTextSymbolizerFromTextSymbolizer(symbolizer, feature);
        break;
      case 'Line':
        olSymbolizer = this.getOlLineSymbolizerFromLineSymbolizer(symbolizer, feature, resolution);
        break;
      case 'Fill':
        olSymbolizer = this.getOlPolygonSymbolizerFromFillSymbolizer(symbolizer, feature);
        break;
      default: {
        // Return the OL default style since the TS type binding does not allow
        // us to set olSymbolizer to undefined
        const fill = new this.olRuntime.style.Fill({
          color: 'rgba(255,255,255,0.4)'
        });
        const stroke = new this.olRuntime.style.Stroke({
          color: '#3399CC',
          width: 1.25
        });
        olSymbolizer = new this.olRuntime.style.Style({
          image: new this.olRuntime.style.Circle({
            fill: fill,
            stroke: stroke,
            radius: 5
          }),
          fill: fill,
          stroke: stroke
        });
        break;
      }
    }

    return olSymbolizer;
  }

  /**
   * Get the OL Style object from an GeoStyler-Style MarkSymbolizer.
   *
   * @param markSymbolizer A GeoStyler-Style MarkSymbolizer.
   * @return The OL Style object
   */
  getOlPointSymbolizerFromMarkSymbolizer(
    markSymbolizer: MarkSymbolizer,
    feature?: OlFeature
  ): OlStyle {
    for (const key of Object.keys(markSymbolizer)) {
      if (isGeoStylerFunction(markSymbolizer[key as keyof MarkSymbolizer])) {
        (markSymbolizer as any)[key] = this.olStyleUtil.evaluateFunction((markSymbolizer as any)[key], feature);
      }
    }

    const strokeColor = markSymbolizer.strokeColor as string;
    const strokeOpacity = markSymbolizer.strokeOpacity as number;
    const strokeWidth = markSymbolizer.strokeWidth as number;
    const fillColor = markSymbolizer.color as string;
    const fillOpacity = markSymbolizer.fillOpacity as number;
    const rotation = Number(markSymbolizer.rotate) * DEGREES_TO_RADIANS;
    const displacement = markSymbolizer.offset as [number, number];

    let olStyle: any;

    if (isPointDefinedAsSvg(markSymbolizer.wellKnownName)) {
      const opacity = markSymbolizer.opacity as number;

      const svg = getPointSvg(markSymbolizer);
      olStyle = new this.olRuntime.style.Style({
        image: new this.olRuntime.style.Icon({
          crossOrigin: 'anonymous',
          ...displacement && { displacement },
          ...OlStyleUtil.checkOpacity(opacity) && { opacity },
          ...rotation && { rotation },
          scale: 1,
          src: getEncodedSvg(svg)
        })
      });
    } else if (OlStyleUtil.getIsFontGlyphBased(markSymbolizer)) {
      const strokeRgbaColor = (strokeColor && OlStyleUtil.checkOpacity(strokeOpacity) ?
        this.olStyleUtil.getRgbaColor(strokeColor, strokeOpacity, feature) :
        strokeColor) as string;
      const fillRgbaColor = (fillColor && OlStyleUtil.checkOpacity(fillOpacity) ?
        this.olStyleUtil.getRgbaColor(fillColor, fillOpacity, feature) :
        fillColor) as string;

      const stroke = new this.olRuntime.style.Stroke({
        ...strokeRgbaColor && { color: strokeRgbaColor as string },
        ...strokeWidth && { width: strokeWidth }
      });

      const fill = new this.olRuntime.style.Fill({
        ...fillRgbaColor && { color: fillRgbaColor as string }
      });

      olStyle = new this.olRuntime.style.Style({
        text: new this.olRuntime.style.Text({
          text: OlStyleUtil.getCharacterForMarkSymbolizer(markSymbolizer),
          font: OlStyleUtil.getTextFontForMarkSymbolizer(markSymbolizer),
          ...fill && { fill },
          ...displacement && { offsetX: displacement[0] },
          ...displacement && { offsetY: displacement[1] },
          ...stroke && { stroke },
          ...rotation && { rotation },
        })
      });
    } else {
      throw new Error('MarkSymbolizer cannot be parsed. Unsupported WellKnownName.');
    }

    if (markSymbolizer.geometry) {
      olStyle.setGeometry(
        markSymbolizer.geometry as Parameters<OlStyle['setGeometry']>[0]
      );
    }

    return olStyle;
  }

  /**
   * Get the OL Style object  from an GeoStyler-Style IconSymbolizer.
   *
   * @param symbolizer  A GeoStyler-Style IconSymbolizer.
   * @return The OL Style object
   */
  getOlIconSymbolizerFromIconSymbolizer(
    symbolizer: IconSymbolizer,
    feat?: OlFeature
  ): OlStyle | OlStyleIcon | OlStyleFunction {
    for (const key of Object.keys(symbolizer)) {
      if (isGeoStylerFunction(symbolizer[key as keyof IconSymbolizer])) {
        (symbolizer as any)[key] = this.olStyleUtil.evaluateFunction((symbolizer as any)[key], feat);
      }
    }

    const baseProps: OlStyleIconOptions = {
      src: isSprite(symbolizer.image) ? symbolizer.image.source as string : symbolizer.image as string,
      crossOrigin: 'anonymous',
      opacity: symbolizer.opacity as number,
      height: symbolizer.size as number,
      // Rotation in openlayers is radians while we use degree
      rotation: (typeof(symbolizer.rotate) === 'number' ? symbolizer.rotate * DEGREES_TO_RADIANS : undefined) as number,
      displacement: symbolizer.offset as [number, number],
      size: isSprite(symbolizer.image) ? symbolizer.image.size as [number, number] : undefined,
      offset: isSprite(symbolizer.image) ? symbolizer.image.position as [number, number] : undefined,
    };

    // check if IconSymbolizer.image contains a placeholder
    const prefix = '\\{\\{';
    const suffix = '\\}\\}';
    const regExp = new RegExp(prefix + '.*?' + suffix, 'g');
    const regExpRes = typeof(symbolizer.image) === 'string' ? symbolizer.image.match(regExp) : null;
    if (regExpRes) {
      // if it contains a placeholder
      // return olStyleFunction
      const olPointStyledIconFn = (feature: any) => {
        let src: string = OlStyleUtil.resolveAttributeTemplate(feature, symbolizer.image as string, '');
        // src can't be blank, would trigger ol errors
        if (!src) {
          src = symbolizer.image + '';
        }
        let image;
        if (this.olIconStyleCache[src]) {
          image = this.olIconStyleCache[src];
          if (baseProps.rotation !== undefined) {
            image.setRotation(baseProps.rotation);
          }
          if (baseProps.opacity !== undefined) {
            image.setOpacity(baseProps.opacity);
          }
        } else {
          image = new this.olRuntime.style.Icon({
            ...baseProps,
            src // order is important
          });
          this.olIconStyleCache[src] = image;
        }
        const style = new this.olRuntime.style.Style({
          image
        });
        if (symbolizer.geometry) {
          style.setGeometry(
            symbolizer.geometry as Parameters<OlStyle['setGeometry']>[0]
          );
        }
        return style;
      };
      return olPointStyledIconFn;
    } else {
      const style = new this.olRuntime.style.Style({
        image: new this.olRuntime.style.Icon({
          ...baseProps
        })
      });
      if (symbolizer.geometry) {
        style.setGeometry(
          symbolizer.geometry as Parameters<OlStyle['setGeometry']>[0]
        );
      }
      return style;
    }
  }

  /**
   * Get the OL Style object from an GeoStyler-Style LineSymbolizer.
   *
   * @param symbolizer A GeoStyler-Style LineSymbolizer.
   * @return The OL Style object
   */
  getOlLineSymbolizerFromLineSymbolizer(
    symbolizer: LineSymbolizer, feat?: OlFeature, resolution?: number
  ): OlStyle | OlStyleStroke | OlStyle[] {
    // graphicStroke will always be evaluated in a function, so we
    // can assume that the feature is available.
    if (symbolizer.graphicStroke) {
      // If graphicStroke is set, we ignore unrelated stroke properties
      return this.getOlGraphicStrokeFromGraphicStroke(symbolizer, feat!, resolution!);
    }
    for (const key of Object.keys(symbolizer)) {
      if (isGeoStylerFunction(symbolizer[key as keyof LineSymbolizer])) {
        (symbolizer as any)[key] = this.olStyleUtil.evaluateFunction((symbolizer as any)[key], feat);
      }
    }
    const color = symbolizer.color as string;
    const opacity = symbolizer.opacity as number;
    const sColor = (color && opacity !== null && opacity !== undefined) ?
      this.olStyleUtil.getRgbaColor(color, opacity, feat) : color;

    const style = new this.olRuntime.style.Style({
      stroke: new this.olRuntime.style.Stroke({
        color: sColor,
        width: symbolizer.width as number,
        lineCap: symbolizer.cap as CapType,
        lineJoin: symbolizer.join as JoinType,
        lineDash: symbolizer.dasharray as number[],
        lineDashOffset: symbolizer.dashOffset as number
      })
    });

    if (symbolizer.geometry) {
      style.setGeometry(
        symbolizer.geometry as Parameters<OlStyle['setGeometry']>[0]
      );
    }

    return style;
  }

  getOlGraphicStrokeFromGraphicStroke(
    symbolizer: LineSymbolizer, feat: OlFeature, resolution: number
  ) {
    let geometry = feat.getGeometry();
    if (symbolizer.geometry && isGeoStylerFunction(symbolizer.geometry)) {
      geometry = this.olStyleUtil.evaluateFunction(
        symbolizer.geometry, feat
      ) as ((OlGeometry) | undefined);
    }
    const lineStrings = this.olGraphicStrokeUtil.getLineStringsFromGeometry(geometry);

    const graphicStroke = symbolizer.graphicStroke!;
    const symbolSize = this.getSymbolSizeFromGraphicStroke(graphicStroke, feat);
    if (symbolSize <= 0) {
      console.warn('Symbol size must be greater than zero for graphic stroke. No graphic will be drawn.');
      return [];
    }
    const symbolRotation = graphicStroke.rotate;
    const evaluatedSymbolRotation = isGeoStylerFunction(symbolRotation)
      ? this.olStyleUtil.evaluateFunction(symbolRotation, feat) as number
      : symbolRotation ?? 0;
    // We currently do not support expressions for dasharrays
    const dashArray = symbolizer.dasharray as number[] | undefined;
    const dashOffset = symbolizer.dashOffset || 0;
    const evaluatedDashOffset = isGeoStylerFunction(dashOffset)
      ? this.olStyleUtil.evaluateFunction(dashOffset, feat) as number
      : dashOffset;

    const symbolizerGenerator = (modifiedGraphicStroke: any) => {
      return this.getOlSymbolizerFromSymbolizer(modifiedGraphicStroke, feat, resolution);
    };

    // For every line in the MultiLineString, we start the pattern at the
    // beginning of the line. This means that the pattern can be
    // discontinuous at vertices where the lines connect.
    return lineStrings.flatMap(line =>
      this.olGraphicStrokeUtil.processLineStringGraphicStroke(
        line,
        symbolSize,
        resolution,
        dashArray,
        evaluatedDashOffset,
        evaluatedSymbolRotation,
        graphicStroke,
        symbolizerGenerator
      )
    );
  }

  /**
   * Get the size of a symbol from graphicStroke.
   * @param graphicStroke The graphicStroke from the LineSymbolizer.
   * @param feat The feature.
   * @returns The size of the symbol in pixels.
   */
  getSymbolSizeFromGraphicStroke(
    graphicStroke: LineSymbolizer['graphicStroke'], feat: OlFeature
  ) {
    let size = 0;
    if (graphicStroke!.kind === 'Mark') {
      const radius = graphicStroke!.radius;
      if (isGeoStylerFunction(radius)) {
        size = (this.olStyleUtil.evaluateFunction(radius, feat) as number) * 2;
      } else {
        size = (radius ?? 0) * 2;
      }
      if (size <= 0) {
        return size;
      }
      const strokeWidth = graphicStroke!.strokeWidth;
      if (isGeoStylerFunction(strokeWidth)) {
        size += this.olStyleUtil.evaluateFunction(strokeWidth, feat) as number;
      } else {
        size += strokeWidth ?? 0;
      }
    } else if (graphicStroke!.kind === 'Icon') {
      const iconSize = graphicStroke!.size;
      if (isGeoStylerFunction(iconSize)) {
        size = this.olStyleUtil.evaluateFunction(iconSize, feat) as number;
      } else {
        size = iconSize ?? 0;
      }
      // size is the icon height. Along the line, the symbol's extent is its
      // width, which depends on the image's aspect ratio.
      size = this.getIconWidthForHeight(graphicStroke!, size) ?? size;
    }
    return size;
  }

  /**
   * Get the width of an icon scaled to the given height, keeping the image's
   * aspect ratio.
   *
   * @param symbolizer The IconSymbolizer.
   * @param height The icon height in pixels.
   * @returns The width in pixels, or undefined if it cannot be determined
   * (image not loaded, or source depending on the feature).
   */
  getIconWidthForHeight(symbolizer: IconSymbolizer, height: number): number | undefined {
    if (height <= 0) {
      return undefined;
    }
    const image = symbolizer.image;
    // Sprites define their own size: scale the width by their aspect ratio
    if (isSprite(image)) {
      const [spriteWidth, spriteHeight] = image.size as [number, number];
      return spriteHeight > 0 ? height * spriteWidth / spriteHeight : undefined;
    }

    // Skip sources without a fixed URL e.g. functions, empty values and
    // {{attribute}} templates
    if (typeof image !== 'string' || image === '' || image.includes('{{')) {
      return undefined;
    }
    // Static images are preloaded in writeStyle so the
    // ImageState should already be LOADED.
    // Create an Icon and let OL work out the width based on the given height.
    const icon = new this.olRuntime.style.Icon({
      src: image,
      crossOrigin: 'anonymous',
      height
    });
    if (icon.getImageState() !== this.olRuntime.ImageState.LOADED) {
      return undefined;
    }
    return icon.getWidth();
  }

  /**
   * Get the OL Style object from an GeoStyler-Style FillSymbolizer.
   *
   * @param symbolizer A GeoStyler-Style FillSymbolizer.
   * @return The OL Style object
   */
  getOlPolygonSymbolizerFromFillSymbolizer(symbolizer: FillSymbolizer, feat?: OlFeature): OlStyle | OlStyleFill {
    for (const key of Object.keys(symbolizer)) {
      if (isGeoStylerFunction(symbolizer[key as keyof FillSymbolizer])) {
        (symbolizer as any)[key] = this.olStyleUtil.evaluateFunction((symbolizer as any)[key], feat);
      }
    }

    const color = symbolizer.color as string;
    const opacity = symbolizer.fillOpacity as number;
    const fColor = color && Number.isFinite(opacity)
      ? this.olStyleUtil.getRgbaColor(color, opacity, feat)
      : color;

    let fill = color
      ? new this.olRuntime.style.Fill({color: fColor})
      : undefined;

    const outlineColor = symbolizer.outlineColor as string;
    const outlineOpacity = symbolizer.outlineOpacity as number;
    const oColor = (outlineColor && Number.isFinite(outlineOpacity))
      ? this.olStyleUtil.getRgbaColor(outlineColor, outlineOpacity, feat)
      : outlineColor;

    const stroke = outlineColor || symbolizer.outlineWidth ? new this.olRuntime.style.Stroke({
      color: oColor,
      width: symbolizer.outlineWidth as number,
      lineDash: symbolizer.outlineDasharray as number[],
    }) : undefined;

    const olStyle = new this.olRuntime.style.Style({
      fill,
      stroke
    });

    if (symbolizer.graphicFill) {
      // graphicFillPadding is [top, right, bottom, left]. Without it, icon
      // fills are seamless.
      const graphicFillPadding = (symbolizer.graphicFillPadding ?? [0, 0, 0, 0]).map(value =>
        isGeoStylerFunction(value) ? this.olStyleUtil.evaluateFunction(value, feat) as number : value
      ) as [number, number, number, number];
      const pattern = this.getOlPatternFromGraphicFill(symbolizer.graphicFill, graphicFillPadding);
      if (!fill) {
        fill = new this.olRuntime.style.Fill({});
      }
      if (pattern) {
        fill.setColor(pattern);
      }
      olStyle.setFill(fill);
    }

    if (symbolizer.geometry) {
      olStyle.setGeometry(
        symbolizer.geometry as Parameters<OlStyle['setGeometry']>[0]
      );
    }

    return olStyle;
  }

  /**
   * Get the pattern for a graphicFill.
   *
   * This creates a CanvasPattern based on the
   * properties of the given PointSymbolizer. Currently,
   * only IconSymbolizer and MarkSymbolizer are supported.
   *
   * @param graphicFill The Symbolizer that holds the pattern config.
   * @param graphicFillPadding Space around each icon tile in pixels, as
   * [top, right, bottom, left]. Defaults to no padding (a seamless fill).
   * Only applies to IconSymbolizers.
   * @returns The created CanvasPattern, or null.
   */
  getOlPatternFromGraphicFill(
    graphicFill: PointSymbolizer,
    graphicFillPadding: [number, number, number, number] = [0, 0, 0, 0]
  ): CanvasPattern | null {
    if (!isIconSymbolizer(graphicFill) && !isMarkSymbolizer(graphicFill)) {
      return null;
    }

    // Temporary canvas.
    // TODO: Can/should we reuse an pre-existing one for efficiency?
    const tmpCanvas: HTMLCanvasElement = document.createElement('canvas');
    const tmpContext = tmpCanvas.getContext('2d') as CanvasRenderingContext2D;

    let canvasSize;
    let iconSize: [number, number] = [8, 8];
    let iconSpacing = 1.5;
    let scaleFactor = 1;

    if (isIconSymbolizer(graphicFill)) {
      const graphicFillStyle: any = this.getOlIconSymbolizerFromIconSymbolizer(graphicFill);

      const graphicFillImage = graphicFillStyle?.getImage();
      // Static images are preloaded in writeStyle, so they are normally
      // already loaded here. Dynamic sources may still be loading.
      graphicFillImage?.load();
      if (graphicFillImage?.getImageState() !== this.olRuntime.ImageState.LOADED) {
        return null;
      }

      // Use the scaled size, so the tile uses the icon's size rather than
      // the image's natural size.
      const naturalSize = graphicFillImage.getSize(); // size before any scaling
      iconSize = [
        Math.round(graphicFillImage.getWidth() ?? naturalSize[0]),
        Math.round(graphicFillImage.getHeight() ?? naturalSize[1])
      ];

      const [top, right, bottom, left] = graphicFillPadding.map(Math.round);
      canvasSize = [
        iconSize[0] + left + right,
        iconSize[1] + top + bottom
      ];

      // Create the context where we'll be drawing the style on.
      // Draw the tile at the device pixel ratio. toContext sizes the
      // canvas to size × pixelRatio and scales the drawing accordingly.
      const pixelRatio = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
      const vectorContext = toContext(tmpContext, {
        size: canvasSize,
        pixelRatio
      });

      // Centre the icon inside the padding
      const pointCoords = [left + iconSize[0] / 2, top + iconSize[1] / 2];
      const pointFeature = new this.olRuntime.Feature(new this.olRuntime.geom.Point(pointCoords));

      vectorContext.drawFeature(pointFeature, graphicFillStyle);
      return tmpContext.createPattern(tmpCanvas, 'repeat');
    }

    const svgPattern = fillPatternSvg(graphicFill);

    const isLineSymbol = LINE_WELLKNOWNNAMES.includes(String(graphicFill.wellKnownName));
    const cleanedWellKnownName = cleanWellKnownName(graphicFill.wellKnownName);
    const isSimplePatternFill = !graphicFill.strokeWidth && NOFILL_WELLKNOWNNAMES.includes(cleanedWellKnownName);
    const isDenseFill = cleanedWellKnownName.startsWith('dense');
    const iconRotation = graphicFill.rotate as number || 0;
    // Hack to try to join lines for hatch patterns, but space out icon patterns.
    // Diagonal lines still do not render nicely in the corners, due to tiling.
    // TODO: Maybe use VendorOption's to control spacing?
    if (isLineSymbol || isSimplePatternFill || isDenseFill) {
      // Extend lines that aren't horizontal or vertical to be full size of the canvas
      const isNotVerticalOrHorizontal = (iconRotation / DEGREES_TO_RADIANS) % 1 !== 0;
      if (isNotVerticalOrHorizontal) {
        scaleFactor = Math.sin(iconRotation * DEGREES_TO_RADIANS);
      }
      iconSpacing = 1;
    }
    const diameter = (graphicFill.radius as number ?? 4) * 2;
    iconSize = [diameter, diameter];
    canvasSize = iconSize.map(item  => item * iconSpacing * scaleFactor);
    tmpCanvas.width = canvasSize[0];
    tmpCanvas.height = canvasSize[1];

    drawSvgToCanvas(svgPattern, tmpContext, canvasSize[0], iconRotation);
    return tmpContext.createPattern(tmpCanvas, 'repeat');
  }

  /**
   * Get the OL StyleFunction object from an GeoStyler-Style TextSymbolizer.
   *
   * @param {TextSymbolizer} textSymbolizer A GeoStyler-Style TextSymbolizer.
   * @return {object} The OL StyleFunction
   */
  getOlTextSymbolizerFromTextSymbolizer(
    symbolizer: TextSymbolizer,
    feat?: OlFeature
  ): OlStyle | OlStyleText | OlStyleFunction {
    for (const key of Object.keys(symbolizer)) {
      if (isGeoStylerFunction(symbolizer[key as keyof TextSymbolizer])) {
        (symbolizer as any)[key] = this.olStyleUtil.evaluateFunction((symbolizer as any)[key], feat);
      }
    }
    const color = symbolizer.color as string;
    let placement = symbolizer.placement;
    if (!placement) {
      // When setting placement it must not be undefined.
      // So we set it to the OL default value.
      placement = 'point';
    }
    if (placement === 'line-center') {
      // line-center not supported by OL.
      // So we use the closest supported value.
      placement = 'line';
    }
    const opacity = symbolizer.opacity as number;
    const fColor = color && Number.isFinite(opacity)
      ? this.olStyleUtil.getRgbaColor(color, opacity, feat)
      : color;

    const haloColor = symbolizer.haloColor as string;
    const haloWidth = symbolizer.haloWidth as number;
    const sColor = haloColor && Number.isFinite(opacity)
      ? this.olStyleUtil.getRgbaColor(haloColor, opacity, feat)
      : haloColor;
    const baseProps: OlStyleTextOptions = {
      font: OlStyleUtil.getTextFont(symbolizer),
      fill: new this.olRuntime.style.Fill({
        color: fColor
      }),
      stroke: new this.olRuntime.style.Stroke({
        color: sColor,
        width: haloWidth ? haloWidth : 0 as number
      }),
      overflow: symbolizer.allowOverlap as boolean,
      offsetX: (symbolizer.offset ? symbolizer.offset[0] : 0) as number,
      offsetY: (symbolizer.offset ? symbolizer.offset[1] : 0) as number,
      rotation: typeof(symbolizer.rotate) === 'number' ? symbolizer.rotate * DEGREES_TO_RADIANS : undefined,
      placement: placement as 'line' | 'point',
      repeat: symbolizer.repeat as number
      // TODO check why props match
      // textAlign: symbolizer.pitchAlignment,
      // textBaseline: symbolizer.anchor
    };

    // check if TextSymbolizer.label contains a placeholder
    const prefix = '\\{\\{';
    const suffix = '\\}\\}';
    const regExp = new RegExp(prefix + '.*?' + suffix, 'g');
    let regExpRes;
    if (!isGeoStylerStringFunction(symbolizer.label) && typeof symbolizer.label === 'string') {
      regExpRes = symbolizer.label.match(regExp);
    }
    if (regExpRes) {
      // if it contains a placeholder
      // return olStyleFunction
      const olPointStyledLabelFn = (feature: any) => {

        const text = new this.olRuntime.style.Text({
          text: OlStyleUtil.resolveAttributeTemplate(feature, symbolizer.label as string, ''),
          ...baseProps
        });

        const style = new this.olRuntime.style.Style({
          text: text
        });

        if (symbolizer.geometry) {
          style.setGeometry(
            symbolizer.geometry as Parameters<OlStyle['setGeometry']>[0]
          );
        }

        return style;
      };
      return olPointStyledLabelFn;
    } else {
      // if TextSymbolizer does not contain a placeholder
      // return OlStyle
      const style = new this.olRuntime.style.Style({
        text: new this.olRuntime.style.Text({
          text: symbolizer.label as string,
          ...baseProps
        })
      });

      if (symbolizer.geometry) {
        style.setGeometry(
          symbolizer.geometry as Parameters<OlStyle['setGeometry']>[0]
        );
      }

      return style;
    }
  }

}

export default OlStyleParser;
