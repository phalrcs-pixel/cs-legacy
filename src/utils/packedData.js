// A smaller, exact form of the public history. The same player ids, names and field lists repeat in
// every kill of every round, so texts and field lists are written once and then referred to by number.
//
// A value is: a number, true, false or null as itself; a text as its place in `texts`, written [place];
// a list as [-1, ...items]; an object as [-2 - place of its field list, ...values].
export const PACKED_VERSION = 1;

export function packData(root) {
  const texts = [], textPlaces = new Map(), shapes = [], shapePlaces = new Map();
  const place = (map, list, key, value) => {
    let found = map.get(key);
    if (found === undefined) { found = list.length; map.set(key, found); list.push(value); }
    return found;
  };
  const pack = (value) => {
    if (typeof value === "string") return [place(textPlaces, texts, value, value)];
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (value === null || typeof value !== "object") return typeof value === "boolean" ? value : null;
    if (typeof value.toJSON === "function") return pack(value.toJSON());
    if (Array.isArray(value)) return [-1, ...value.map(pack)];
    const keys = Object.keys(value).filter((key) => value[key] !== undefined);
    return [-2 - place(shapePlaces, shapes, JSON.stringify(keys), keys), ...keys.map((key) => pack(value[key]))];
  };
  const packed = pack(root);
  return { packed: PACKED_VERSION, texts, shapes, root: packed };
}

export function unpackData({ texts, shapes, root }) {
  const unpack = (value) => {
    if (value === null || typeof value !== "object") return value;
    const kind = value[0];
    if (kind >= 0) return texts[kind];
    if (kind === -1) {
      const list = new Array(value.length - 1);
      for (let index = 1; index < value.length; index += 1) list[index - 1] = unpack(value[index]);
      return list;
    }
    const keys = shapes[-2 - kind], object = {};
    for (let index = 0; index < keys.length; index += 1) object[keys[index]] = unpack(value[index + 1]);
    return object;
  };
  return unpack(root);
}
