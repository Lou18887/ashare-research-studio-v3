CREATE TABLE spot(code TEXT PRIMARY KEY,name TEXT,price REAL,pct REAL,pct60 REAL,amount REAL,turnover REAL,pe REAL,pb REAL,float_cap REAL,roe REAL,rev_yoy REAL,profit_yoy REAL,cashflow REAL,industry TEXT,report TEXT,trade_date TEXT,source TEXT,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
ALTER TABLE market_summary ADD COLUMN amount REAL;
