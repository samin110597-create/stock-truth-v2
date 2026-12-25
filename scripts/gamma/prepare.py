"""Build a small, disposable research panel from timestamped end-of-day chains.
Source: Philipp D. Dubach, Historical Options Dataset, preserved at
https://github.com/anahatsingh-ui/options-dataset-hist. No raw data is published.
"""
import json
import sys
import tempfile
import time
import urllib.request
from pathlib import Path
import numpy as np
import pandas as pd

SOURCE = 'https://raw.githubusercontent.com/anahatsingh-ui/options-dataset-hist/37f6c456fe1a4775c875673fb8ef907d5cd2fd66/'


def read(path, columns):
    for attempt in range(3):
        try:
            with tempfile.TemporaryDirectory() as tmp:
                target = Path(tmp) / 'frame.parquet'
                urllib.request.urlretrieve(SOURCE + path, target)
                return pd.read_parquet(target, columns=columns)
        except Exception:
            if attempt == 2:
                raise
            time.sleep(3*(attempt+1))


def panel(ticker):
    root = ticker.lower() + '/'
    prices = read(root+'underlying_prices.parquet', ['date','symbol','open','high','low','close','volume','split_coefficient'])
    prices = prices.loc[prices.date.astype(str)>='2018-01-01'].copy()
    prices.date = pd.to_datetime(prices.date)
    prices = prices.sort_values('date').set_index('date')
    assert prices.symbol.eq(ticker).all() and prices.index.is_unique and (prices.split_coefficient.dropna() == 1).all()
    # The IWM file has null split metadata. Reject potential discontinuities instead of adjusting by guesswork.
    assert (prices.open / prices.close.shift(1)).dropna().between(.65,1.35).all()
    assert (prices.low > 0).all() and (prices[['close','open']].min(axis=1) >= prices.low).all()
    assert (prices[['close','open']].max(axis=1) <= prices.high).all()
    parts = []
    for year in range(2019, 2026):
        df = read(root+f'options_{year}.parquet',
                  ['date','symbol','expiration','strike','type','open_interest','gamma'])
        assert df.symbol.eq(ticker).all(), list(df.symbol.unique())[:2]
        df['date'] = pd.to_datetime(df.date)
        dte = (pd.to_datetime(df.expiration)-df.date).dt.days
        side = df.type.str.lower().map({'call':1, 'put':-1, 'c':1, 'p':-1})
        assert side.notna().all(), df.type.unique()
        spot = df.date.map(prices.close)
        ok = (dte.between(1,45) & (df.strike/spot).between(.90,1.10)
              & (df.open_interest>0) & (df.gamma>0) & np.isfinite(df.gamma))
        # Dollar factor 100 * spot**2 * .01 is common to all strikes and cancels.
        df['g'] = df.gamma * df.open_interest * side
        net = df.loc[ok].groupby(['date','strike'])['g'].sum()
        gross = net.abs().groupby(level=0).sum()
        count = net.groupby(level=0).size()
        both = side[ok].groupby(df.date[ok]).nunique()
        pressure = net.groupby(level=0).sum() / gross
        p = pressure[(gross>0) & (count>=3) & (both==2)]
        if not len(p):
            raise ValueError(f'No usable two-sided exposure for {ticker} {year}')
        print('COVERAGE',ticker,year,len(p),flush=True)
        parts.append(p)
        del df
    prices['pressure'] = pd.concat(parts)
    prices = prices.reset_index()
    prices['date'] = prices.date.dt.strftime('%Y-%m-%d')
    return json.loads(prices.to_json(orient='records',double_precision=12))


if __name__ == '__main__':
    data = {s:panel(s) for s in ('IWM','QQQ','SPY')}
    Path(sys.argv[1]).write_text(json.dumps(data,allow_nan=False))
