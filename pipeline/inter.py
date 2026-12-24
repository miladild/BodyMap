import asyncio, time
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':1440,'height':900})
        logs=[]
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type in ('error','warning') and 'GPU stall' not in m.text else None)
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR {e}'))
        t0=time.time()
        await pg.goto('http://localhost:8765/index.html')
        await pg.wait_for_function('window.READY===true', timeout=180000)
        print('ready s', round(time.time()-t0,1), 'internal load ms', await pg.evaluate('window.__loadMs'))
        await pg.evaluate('window.__still=true')
        info = await pg.evaluate('(()=>{const r=window.__app.V.renderer; r.info.autoReset=true; window.__app.V.request(); return 0})()')
        await pg.wait_for_timeout(1500)
        print('render info', await pg.evaluate('JSON.stringify(window.__app.V.renderer.info.render)'), 'stats', await pg.evaluate('JSON.stringify(window.__stats)'))
        box = await pg.locator('#gl').bounding_box(); cx=box['x']+box['width']/2; cy=box['y']+box['height']/2
        cam0 = await pg.evaluate('window.__app.V.camera.position.toArray().map(x=>x.toFixed(3)).join(",")')
        await pg.mouse.move(cx-300,cy); await pg.mouse.down(); 
        for i in range(10): await pg.mouse.move(cx-300+20*i, cy+3*i); await pg.wait_for_timeout(30)
        await pg.mouse.up(); await pg.wait_for_timeout(1500)
        cam1 = await pg.evaluate('window.__app.V.camera.position.toArray().map(x=>x.toFixed(3)).join(",")')
        print('drag orbit moved camera:', cam0 != cam1, cam0, '->', cam1)
        await pg.mouse.wheel(0,-400); await pg.wait_for_timeout(800)
        print('zoom dist', await pg.evaluate('window.__app.V.camera.position.distanceTo(window.__app.V.controls.target).toFixed(3)'))
        # reset and hover/click on torso
        await pg.evaluate("document.querySelector('[data-cam=front]').click()"); await pg.wait_for_timeout(1800)
        await pg.evaluate("document.querySelector('#clear').click()"); await pg.wait_for_timeout(500)
        hit=None
        for dy in [-120,-60,0,40]:
            await pg.mouse.move(cx+25, cy+dy); await pg.wait_for_timeout(700)
            tip = await pg.evaluate("document.querySelector('#tip').classList.contains('on') ? document.querySelector('#tip').textContent : ''")
            if tip: hit=(dy,tip); break
        print('hover tooltip:', hit)
        if hit:
            await pg.mouse.click(cx+25, cy+hit[0]); await pg.wait_for_timeout(800)
            print('card:', await pg.evaluate("document.querySelector('#card').classList.contains('on') && document.querySelector('#card').innerText.replace(/\\n+/g,' | ').slice(0,300)"))
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300)
        print('card closed:', not await pg.evaluate("document.querySelector('#card').classList.contains('on')"))
        await pg.fill('#find','psoas'); await pg.wait_for_timeout(1500)
        print('search results:', await pg.evaluate("document.querySelector('#results').innerText"), 'depth', await pg.evaluate('window.__S.depth'), 'found', await pg.evaluate('window.__S.found.size'))
        await pg.fill('#find',''); 
        await pg.evaluate("document.querySelector('.lrow[data-id=SBL] .pick').click()"); await pg.wait_for_timeout(1500)
        await pg.evaluate("document.querySelector('#play').click()"); await pg.wait_for_timeout(5200)
        print('playing step', await pg.evaluate('window.__S.step'), await pg.evaluate('window.__S.playing'), 'caption:', await pg.evaluate("document.querySelector('#caption').innerText"))
        await pg.mouse.move(cx,cy); await pg.mouse.down(); await pg.mouse.up(); await pg.wait_for_timeout(300)
        print('play cancelled by mouse:', not await pg.evaluate('window.__S.playing'))
        await pg.evaluate("document.querySelector('[data-st=\"3\"]').click()"); await pg.wait_for_timeout(1500)
        print('station focus step', await pg.evaluate('window.__S.step'), 'live:', await pg.evaluate("document.querySelector('#live').textContent"))
        await pg.evaluate("document.querySelector('[data-sex=f]').click()"); await pg.wait_for_timeout(1500)
        print('morph', await pg.evaluate('window.__S.m'))
        await pg.evaluate("document.querySelector('#layers-btn').click()"); await pg.wait_for_timeout(200)
        await pg.click('#ly-bone'); await pg.click('#ly-skin'); await pg.wait_for_timeout(400)
        print('layers', await pg.evaluate('JSON.stringify(window.__S.layers)'))
        await pg.focus('#gl'); c0 = await pg.evaluate('window.__app.V.camera.position.x')
        await pg.keyboard.press('ArrowLeft'); await pg.keyboard.press('+'); await pg.wait_for_timeout(500)
        print('keyboard orbit moved', c0 != await pg.evaluate('window.__app.V.camera.position.x'))
        await pg.keyboard.press('Escape'); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300)
        print('esc cleared sel', await pg.evaluate('window.__S.sel.length'))
        await pg.evaluate("document.querySelector('#all').click()"); await pg.wait_for_timeout(1500)
        await pg.screenshot(path='shots/sh_all.png')
        print('LOGS:', logs)
        await b.close()
asyncio.run(main())
