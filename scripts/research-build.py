"""Render daily scores from the two original Python projects. No raw feed is copied."""
from pathlib import Path
import json
import re
import sys
import time
import pandas as pd
import math

sys.path[:0]=[str(Path(sys.argv[1]).resolve()), str(Path(sys.argv[2]).resolve())]
from dashboard_score import screen
from momentum_model import momentum

def load_history(raw):
    symbol=raw.get("symbol","")
    block=raw.get("timeframes",{}).get("1D") or {}
    if not re.fullmatch("[A-Z]{1,6}",symbol) or not block.get("bars"):
        return None
    rows=[b for b in block["bars"] if b.get("complete") is True and 0 < (b.get("end_ts") or 0) <= time.time()]
    if len(rows)<50:
        return None
    frame=pd.DataFrame(rows).set_index("date")[["open","high","low","close","volume"]]
    frame.index=pd.to_datetime(frame.index)
    frame.columns=frame.columns.str.title()
    frame=frame.sort_index().tail(300)
    if not frame.index.is_unique or frame[["Open","High","Low","Close"]].isna().any().any():
        return None
    if (frame.Low<=0).any() or (frame.High<frame[["Close","Open"]].max(axis=1)).any() or (frame.Low>frame[["Close","Open"]].min(axis=1)).any():
        return None
    return frame

frames={}
review=set()
for path in sorted(Path("dist/data/raw").glob("*.json")):
    raw=json.loads(path.read_text())
    if raw.get("symbol")!=path.stem:
        continue
    df=load_history(raw)
    if df is not None:
        frames[path.stem]=df
        b=raw["timeframes"]["1D"]
        if b.get("quality")!="PASS" or b.get("status")!="COMPLETED BAR":
            review.add(path.stem)
out=[]
for symbol,df in frames.items():
    result=momentum(df)
    if not result:
        continue
    screen_data=None
    if "SPY" in frames and not df.Volume.isna().any():
        screen_data=screen(symbol,df,frames["SPY"])
    payload=dict(symbol=symbol,day=str(df.index[-1].date()),mark=float(df.Close.iloc[-1]),
                 review=symbol in review or "SPY" in review, count=len(df), **result, **(screen_data or {}))
    out.append({k:v if not isinstance(v,float) or math.isfinite(v) else None for k,v in payload.items()})
if not out:
    raise ValueError("No single-instrument series found")
Path("dist/research/rows.json").write_text(json.dumps({"built":int(time.time()),"rows":out},allow_nan=False))
print("Daily research coverage",len(out),"momentum,",sum("screen" in r for r in out),"screener")
