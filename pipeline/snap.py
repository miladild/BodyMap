import sys, asyncio, time, json
from playwright.async_api import async_playwright
# usage: snap.py url out.png [w h] [js-before-shot...]
async def main():
    url, out = sys.argv[1], sys.argv[2]
    w = int(sys.argv[3]) if len(sys.argv)>3 else 1440; h = int(sys.argv[4]) if len(sys.argv)>4 else 900
    js = sys.argv[5:] 
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':w,'height':h})
        logs=[]
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}'))
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR {e}'))
        t0=time.time()
        await pg.goto(url)
        try:
            await pg.wait_for_function('window.READY===true || window.FAIL', timeout=int(__import__('os').environ.get('TMO','180000')))
        except Exception as e:
            print('TIMEOUT'); print('\n'.join(logs)); await b.close(); return
        print('ready', round(time.time()-t0,1))
        for j in js:
            if j.startswith('wait:'): await pg.wait_for_timeout(int(j[5:])); continue
            r = await pg.evaluate(j); 
            if r is not None: print('js->', r)
        await pg.wait_for_timeout(1500)
        t1=time.time(); await pg.screenshot(path=out); print('shot', round(time.time()-t1,1))
        print('\n'.join(l for l in logs if 'GPU stall' not in l)[:3000])
        await b.close()
asyncio.run(main())
