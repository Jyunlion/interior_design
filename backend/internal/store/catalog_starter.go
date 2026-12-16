package store

import (
	"context"
	"fmt"
)

type starterItem struct {
	trade string
	name  string
	unit  string
}

var starterCatalog = []starterItem{
	{"保護", "地面保護工程", "坪"},
	{"保護", "電梯及公共區域保護", "式"},
	{"保護", "門框保護", "樘"},
	{"拆除", "地坪磁磚打除", "坪"},
	{"拆除", "壁面磁磚打除", "坪"},
	{"拆除", "隔間牆拆除", "坪"},
	{"拆除", "舊天花板拆除", "坪"},
	{"拆除", "舊櫥櫃拆除", "式"},
	{"拆除", "廢棄物清運", "車"},
	{"水電", "全室配電線路更新", "式"},
	{"水電", "插座開關新增", "處"},
	{"水電", "冷熱水管更新", "式"},
	{"水電", "排水管路配置", "處"},
	{"水電", "電箱更換", "組"},
	{"水電", "網路電話線配置", "處"},
	{"水電", "燈具迴路配線", "處"},
	{"泥作", "浴室地壁磁磚", "坪"},
	{"泥作", "地坪磁磚鋪設", "坪"},
	{"泥作", "地坪整平", "坪"},
	{"泥作", "砌磚牆", "坪"},
	{"泥作", "壁面粉光", "坪"},
	{"泥作", "門檻石", "處"},
	{"防水", "浴室地壁防水", "坪"},
	{"防水", "陽台地坪防水", "坪"},
	{"防水", "窗框防水填縫", "樘"},
	{"木作", "平釘天花板", "坪"},
	{"木作", "造型天花板", "坪"},
	{"木作", "窗簾盒", "尺"},
	{"木作", "間接照明燈溝", "尺"},
	{"木作", "木作隔間牆", "坪"},
	{"木作", "木作櫃體", "尺"},
	{"木作", "木作門片及門框", "樘"},
	{"油漆", "批土打磨", "坪"},
	{"油漆", "天花板乳膠漆", "坪"},
	{"油漆", "壁面乳膠漆", "坪"},
	{"油漆", "木作櫃體噴漆", "尺"},
	{"油漆", "門片噴漆", "樘"},
	{"系統櫃", "系統衣櫃", "尺"},
	{"系統櫃", "系統書櫃", "尺"},
	{"系統櫃", "系統鞋櫃", "尺"},
	{"系統櫃", "系統電視櫃", "尺"},
	{"系統櫃", "玻璃門片", "才"},
	{"燈具", "崁燈", "組"},
	{"燈具", "吸頂燈", "組"},
	{"燈具", "軌道燈", "組"},
	{"燈具", "燈具安裝", "處"},
	{"電器", "抽油煙機安裝", "組"},
	{"電器", "熱水器安裝", "組"},
	{"清潔", "粗清", "式"},
	{"清潔", "細清", "坪"},
}

type StarterCatalogResult struct {
	Added int `json:"added"`
}

func (s *Store) AddStarterCatalog(ctx context.Context) (StarterCatalogResult, error) {
	result := StarterCatalogResult{}
	err := s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		for _, item := range starterCatalog {
			inserted, err := tx.ExecContext(ctx,
				`INSERT INTO catalog_items (trade, name, unit, unit_price, brand_model, updated_at)
				 SELECT ?, ?, ?, 0, '', ?
				 WHERE NOT EXISTS (SELECT 1 FROM catalog_items WHERE trade = ? AND name = ? AND unit = ?)
				 ON CONFLICT DO NOTHING`,
				item.trade, item.name, item.unit, now, item.trade, item.name, item.unit)
			if err != nil {
				return fmt.Errorf("add starter catalog: %w", err)
			}
			if affected, _ := inserted.RowsAffected(); affected > 0 {
				result.Added++
			}
		}
		return nil
	})
	return result, err
}
