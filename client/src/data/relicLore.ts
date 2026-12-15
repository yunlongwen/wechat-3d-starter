export interface RelicLoreEntry {
  id: string;
  name: string;
  eraTag: string;
  lore: string;
}

export const DAQIN_RELIC_LORE: RelicLoreEntry[] = [
  {
    id: "grain_bag",
    name: "粟米粮袋",
    eraTag: "商鞅耕战",
    lore: "秦行耕战之策，关中粟米经渭水漕运直抵前线，兵马未动粮草先行。",
  },
  {
    id: "bamboo_scrolls",
    name: "竹简法令",
    eraTag: "商鞅变法",
    lore: "秦简律令详明严苛，怕潮忌浸水线，须置于高舱干爽处方能传谕郡县。",
  },
  {
    id: "shangyang_fangsheng",
    name: "商鞅方升箱",
    eraTag: "统一度量",
    lore: "公元前344年商鞅监造标准量器，青铜铸造份量极沉，奠定大秦度量衡之基。",
  },
  {
    id: "wood_crate",
    name: "原木长箱",
    eraTag: "关中官造",
    lore: "少府标准榫卯木箱，坚固规整，常垫于货舱底层承载重器与防潮。",
  },
  {
    id: "bronze_ding",
    name: "青铜小鼎",
    eraTag: "礼器重宝",
    lore: "三足双耳青铜礼器，象征秦室威仪，极重且珍贵，宜居舱中压舱。",
  },
  {
    id: "salt_jar",
    name: "巴蜀盐罐",
    eraTag: "天府盐铁",
    lore: "蜀地井盐乃行军必需，陶罐易碎不可受重压，与粮袋相邻可激活行军补给。",
  },
  {
    id: "qin_crossbow_case",
    name: "秦弩木匣",
    eraTag: "虎狼强军",
    lore: "秦弩机括精密、射程冠绝战国，部件标准化互换，堪称古代军工典范。",
  },
  {
    id: "chariot_frame_l",
    name: "战车L型车架",
    eraTag: "车同轨",
    lore: "异形战车构件占格刁钻但军功极高，见证大秦从战车驰道迈向车同轨。",
  },
];

export const CIVILIZATION_MILESTONES: Array<{ chapter: string; title: string; status: string }> = [
  { chapter: "第1章", title: "商鞅立木（变法起步）", status: "进行中" },
  { chapter: "第2-5章", title: "河西·入蜀·渭水·函谷", status: "待解锁" },
  { chapter: "第6-12章", title: "破六国·咸阳一统天下", status: "待解锁" },
  { chapter: "第13章+", title: "超秦演进·墨家天工/远洋宝船/星海方舟", status: "远景纪元" },
];
