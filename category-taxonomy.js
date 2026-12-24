// 商品分类_大小类.xlsx · 商品分类 A1:G60 · 已启用
const categoryTaxonomy = [
  {
    "code": "AA",
    "name": "水上运动",
    "children": [
      {
        "code": "AA-01",
        "name": "脚蹼"
      },
      {
        "code": "AA-02",
        "name": "全脸浮潜面罩"
      },
      {
        "code": "AA-03",
        "name": "潜水面镜"
      },
      {
        "code": "AA-04",
        "name": "呼吸管"
      },
      {
        "code": "AA-05",
        "name": "潜水两件套（面镜＋呼吸管）"
      },
      {
        "code": "AA-06",
        "name": "潜水三件套（面镜＋呼吸管＋脚蹼）"
      },
      {
        "code": "AA-07",
        "name": "游泳眼镜"
      },
      {
        "code": "AA-08",
        "name": "泳帽"
      },
      {
        "code": "AA-09",
        "name": "游泳耳塞与鼻夹"
      },
      {
        "code": "AA-10",
        "name": "浮潜组合（全脸面罩＋脚蹼）"
      },
      {
        "code": "AA-11",
        "name": "水上运动替换配件"
      },
      {
        "code": "AA-12",
        "name": "半脸浮潜面罩"
      },
      {
        "code": "AA-13",
        "name": "泳衣套装"
      },
      {
        "code": "AA-14",
        "name": "游泳两件套（泳帽+泳镜）"
      }
    ]
  },
  {
    "code": "AB",
    "name": "冰雪运动",
    "children": [
      {
        "code": "AB-01",
        "name": "滑雪眼镜"
      }
    ]
  },
  {
    "code": "AC",
    "name": "船舶与航海",
    "children": [
      {
        "code": "AC-01",
        "name": "船绳与系泊绳"
      }
    ]
  },
  {
    "code": "AD",
    "name": "露营与徒步",
    "children": [
      {
        "code": "AD-01",
        "name": "沙滩帐篷"
      },
      {
        "code": "AD-02",
        "name": "沙滩椅"
      }
    ]
  },
  {
    "code": "AE",
    "name": "运动健身",
    "children": [
      {
        "code": "AE-01",
        "name": "负重手环"
      }
    ]
  },
  {
    "code": "AF",
    "name": "球拍运动",
    "children": [
      {
        "code": "AF-01",
        "name": "匹克球"
      },
      {
        "code": "AF-02",
        "name": "球拍握把绑带"
      }
    ]
  },
  {
    "code": "AG",
    "name": "汽车内饰配件",
    "children": [
      {
        "code": "AG-01",
        "name": "汽车挡风玻璃雪挡"
      }
    ]
  },
  {
    "code": "AH",
    "name": "家居收纳",
    "children": [
      {
        "code": "AH-01",
        "name": "真空压缩收纳袋套装（含泵）"
      },
      {
        "code": "AH-02",
        "name": "真空抽气泵"
      },
      {
        "code": "AH-03",
        "name": "真空压缩收纳袋"
      },
      {
        "code": "AH-04",
        "name": "收纳柜"
      },
      {
        "code": "AH-05",
        "name": "收纳柜"
      },
      {
        "code": "AH-06",
        "name": "收纳架"
      },
      {
        "code": "AH-07",
        "name": "排钩"
      }
    ]
  },
  {
    "code": "AJ",
    "name": "家居装饰",
    "children": [
      {
        "code": "AJ-01",
        "name": "钩针装饰摆件"
      },
      {
        "code": "AJ-02",
        "name": "门廊鹅装饰服饰"
      }
    ]
  },
  {
    "code": "AK",
    "name": "节庆与派对装饰",
    "children": [
      {
        "code": "AK-01",
        "name": "万圣节蜘蛛网装饰"
      },
      {
        "code": "AK-02",
        "name": "圣帕特里克节门廊鹅服饰"
      },
      {
        "code": "AK-03",
        "name": "南瓜雕刻工具套装"
      }
    ]
  },
  {
    "code": "AL",
    "name": "文具与办公用品",
    "children": [
      {
        "code": "AL-01",
        "name": "自动铅笔套装"
      },
      {
        "code": "AL-02",
        "name": "中性笔"
      },
      {
        "code": "AL-03",
        "name": "荧光笔"
      },
      {
        "code": "AL-04",
        "name": "笔袋"
      },
      {
        "code": "AL-05",
        "name": "铅笔盒"
      },
      {
        "code": "AL-06",
        "name": "便利贴"
      },
      {
        "code": "AL-07",
        "name": "笔记本"
      },
      {
        "code": "AL-08",
        "name": "自动铅笔芯"
      },
      {
        "code": "AL-09",
        "name": "橡皮擦"
      }
    ]
  },
  {
    "code": "AM",
    "name": "手工艺与雕刻",
    "children": [
      {
        "code": "AM-01",
        "name": "雕刻工具套装"
      }
    ]
  },
  {
    "code": "AN",
    "name": "电动工具配件",
    "children": [
      {
        "code": "AN-01",
        "name": "多功能切割锯片"
      }
    ]
  },
  {
    "code": "AP",
    "name": "按摩与热敷护理",
    "children": [
      {
        "code": "AP-01",
        "name": "脚底按摩仪"
      },
      {
        "code": "AP-02",
        "name": "头部按摩仪"
      },
      {
        "code": "AP-03",
        "name": "加热震动护肘"
      },
      {
        "code": "AP-04",
        "name": "加热震动护肩"
      },
      {
        "code": "AP-05",
        "name": "加热披肩"
      },
      {
        "code": "AP-06",
        "name": "加热护腰"
      },
      {
        "code": "AP-07",
        "name": "热敷眼罩"
      },
      {
        "code": "AP-08",
        "name": "加热腕带"
      },
      {
        "code": "AP-09",
        "name": "胸部按摩仪"
      }
    ]
  },
  {
    "code": "AQ",
    "name": "皮肤与身体护理",
    "children": [
      {
        "code": "AQ-01",
        "name": "面颈护理套装"
      },
      {
        "code": "AQ-02",
        "name": "修脚器"
      },
      {
        "code": "AQ-03",
        "name": "理疗灯板"
      }
    ]
  },
  {
    "code": "AR",
    "name": "口腔护理",
    "children": [
      {
        "code": "AR-01",
        "name": "扁桃体结石吸取器"
      }
    ]
  },
  {
    "code": "AS",
    "name": "母婴出行",
    "children": [
      {
        "code": "AS-01",
        "name": "妈咪包"
      }
    ]
  },
  {
    "code": "AT",
    "name": "风扇与空气循环",
    "children": [
      {
        "code": "AT-01",
        "name": "便携充电风扇"
      }
    ]
  }
];
