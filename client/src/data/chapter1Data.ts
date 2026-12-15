import type { CargoDefinition, GridDimensions, BoatStabilitySpec, SynergyRule } from "../core/types";

export interface LevelConfig {
  id: string;
  title: string;
  brief: string;
  boat: {
    name: string;
    dimensions: GridDimensions;
    stability: BoatStabilitySpec;
  };
  starTargets: [number, number, number];
  cargoQueue: string[];
}

export interface ChapterConfig {
  schemaVersion: string;
  chapterId: string;
  chapterNumber: number;
  title: string;
  era: string;
  eraLabel: string;
  synergyRules: SynergyRule[];
  cargoCatalog: CargoDefinition[];
  levels: LevelConfig[];
}

export const CHAPTER1_DATA: ChapterConfig = {
  schemaVersion: "1.0",
  chapterId: "ch01_shangyang",
  chapterNumber: 1,
  title: "商鞅立木",
  era: "warring_states_qin",
  eraLabel: "战国 · 变法起步",
  synergyRules: [
    { id: "reform_standard", name: "变法维新", groups: ["law", "measure"], bonusRate: 0.25 },
    { id: "march_supply", name: "行军补给", groups: ["grain", "salt"], bonusRate: 0.2 },
  ],
  cargoCatalog: [
    {
      id: "grain_bag",
      name: "粟米粮袋",
      era: "warring_states_qin",
      voxels: [{ x: 0, y: 0, z: 0 }],
      weight: 2,
      baseScore: 100,
      tags: [],
      synergyGroup: "grain",
    },
    {
      id: "bamboo_scrolls",
      name: "竹简法令",
      era: "warring_states_qin",
      voxels: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }],
      weight: 1,
      baseScore: 140,
      tags: ["moisture_sensitive"],
      synergyGroup: "law",
    },
    {
      id: "shangyang_fangsheng",
      name: "商鞅方升箱",
      era: "warring_states_qin",
      voxels: [{ x: 0, y: 0, z: 0 }],
      weight: 5,
      baseScore: 220,
      tags: ["heavy"],
      synergyGroup: "measure",
    },
    {
      id: "wood_crate",
      name: "原木长箱",
      era: "warring_states_qin",
      voxels: [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 2, y: 0, z: 0 }],
      weight: 3,
      baseScore: 180,
      tags: [],
    },
    {
      id: "bronze_ding",
      name: "青铜小鼎",
      era: "warring_states_qin",
      voxels: [
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 },
        { x: 0, y: 0, z: 1 },
        { x: 1, y: 0, z: 1 },
      ],
      weight: 7,
      baseScore: 360,
      tags: ["heavy", "relic"],
    },
    {
      id: "salt_jar",
      name: "巴蜀盐罐",
      era: "warring_states_qin",
      voxels: [{ x: 0, y: 0, z: 0 }],
      weight: 1,
      baseScore: 130,
      tags: ["fragile"],
      synergyGroup: "salt",
    },
    {
      id: "qin_crossbow_case",
      name: "秦弩木匣",
      era: "warring_states_qin",
      voxels: [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }],
      weight: 3,
      baseScore: 200,
      tags: [],
      synergyGroup: "weapon",
    },
    {
      id: "chariot_frame_l",
      name: "战车L型车架",
      era: "warring_states_qin",
      voxels: [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }],
      weight: 4,
      baseScore: 280,
      tags: ["relic"],
    },
  ],
  levels: [
    {
      id: "ch01_lv01",
      title: "徙木立信",
      brief: "商鞅变法伊始，装运首批粟米与原木箱抵栎阳，熟悉3D装舱与旋转。",
      boat: { name: "渭水轻木筏", dimensions: { width: 4, height: 2, length: 5 }, stability: { rollThreshold: 14, pitchThreshold: 18 } },
      starTargets: [400, 700, 950],
      cargoQueue: ["grain_bag", "grain_bag", "wood_crate", "grain_bag", "qin_crossbow_case", "wood_crate", "grain_bag", "grain_bag"],
    },
    {
      id: "ch01_lv02",
      title: "统一度量",
      brief: "首批商鞅方升铸成，单件极重，需左右配平以防漕船倾覆。",
      boat: { name: "渭水木漕船", dimensions: { width: 4, height: 2, length: 5 }, stability: { rollThreshold: 12, pitchThreshold: 16 } },
      starTargets: [550, 900, 1250],
      cargoQueue: ["grain_bag", "shangyang_fangsheng", "grain_bag", "shangyang_fangsheng", "wood_crate", "qin_crossbow_case", "grain_bag", "shangyang_fangsheng"],
    },
    {
      id: "ch01_lv03",
      title: "鸣锣启航",
      brief: "军需达标即可鸣锣开拔；若敢再多塞高价器物，可冲刺三星大捷。",
      boat: { name: "渭水木漕船", dimensions: { width: 4, height: 2, length: 5 }, stability: { rollThreshold: 12, pitchThreshold: 16 } },
      starTargets: [650, 1050, 1450],
      cargoQueue: ["grain_bag", "salt_jar", "qin_crossbow_case", "shangyang_fangsheng", "wood_crate", "bronze_ding", "salt_jar", "grain_bag", "qin_crossbow_case"],
    },
    {
      id: "ch01_lv04",
      title: "盐铁重器",
      brief: "青铜重鼎与巴蜀盐罐同船：切忌重货压碎易碎盐罐，巧用底层压舱。",
      boat: { name: "渭水木漕船", dimensions: { width: 4, height: 2, length: 5 }, stability: { rollThreshold: 11, pitchThreshold: 15 } },
      starTargets: [750, 1200, 1650],
      cargoQueue: ["grain_bag", "salt_jar", "bronze_ding", "grain_bag", "shangyang_fangsheng", "salt_jar", "wood_crate", "qin_crossbow_case", "shangyang_fangsheng", "grain_bag"],
    },
    {
      id: "ch01_lv05",
      title: "新法出关",
      brief: "竹简法令怕潮忌放水线底层，配合战车L型构件立体嵌合，支前函谷！",
      boat: { name: "渭水加长漕船", dimensions: { width: 4, height: 3, length: 5 }, stability: { rollThreshold: 11, pitchThreshold: 15 } },
      starTargets: [900, 1400, 1950],
      cargoQueue: ["grain_bag", "wood_crate", "bamboo_scrolls", "shangyang_fangsheng", "chariot_frame_l", "salt_jar", "bamboo_scrolls", "bronze_ding", "qin_crossbow_case", "chariot_frame_l"],
    },
  ],
};
