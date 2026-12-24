import sys, asyncio, time
from playwright.async_api import async_playwright
SC={
 'open':(1440,900,[]),
 'fem':(1440,900,["document.querySelector('[data-sex=f]').click()","wait:1200"]),
 'func':(1440,900,["document.querySelector('.lrow[data-id=BFL] .pick').click()","document.querySelector('.lrow[data-id=FFL] .add').click()","document.querySelector('[data-cam=back]').click()","wait:1500"]),
 'dfl':(1440,900,["document.querySelector('.lrow[data-id=DFL] .pick').click()","wait:1600"]),
 'close':(1440,900,["document.querySelector('#clear').click()","window.__fly(0.06,1.22,0.10, 0.45, 0.10, 0.75)","wait:1500"]),
 'mobile':(390,844,[]),
 'sbl':(1440,900,["document.querySelector('.lrow[data-id=SBL] .pick').click()","wait:1600"]),
 'skinm':(900,900,["document.querySelector('#clear').click()","(()=>{const a=window.__app;Object.assign(a.S.layers,{sup:false,deep:false,bone:false,skin:true});a.S.skinOp=1;a.applyAll();window.__fly(0,1.0,0.05, 0.5,0.1,1.6)})()","wait:800"]),
 'skinf':(900,900,["document.querySelector('#clear').click()","document.querySelector('[data-sex=f]').click()","(()=>{const a=window.__app;Object.assign(a.S.layers,{sup:false,deep:false,bone:false,skin:true});a.S.skinOp=1;a.applyAll();window.__fly(0,1.0,0.05, 0.5,0.1,1.6)})()","wait:1500"]),
 'femclose':(1000,800,["document.querySelector('#clear').click()","document.querySelector('[data-sex=f]').click()","wait:1200","window.__fly(0.0,1.15,0.05, 0.75,0.25,1.05)","wait:800"]),
 'p1f':(1440,900,["document.querySelector('#clear').click()","document.querySelector('[data-cam=front]').click()","document.querySelector('[data-peel=\"1\"]').click()","wait:2500"]),
 'p2f':(1440,900,["document.querySelector('#clear').click()","document.querySelector('[data-cam=front]').click()","document.querySelector('#mlabels').click()","document.querySelector('[data-peel=\"2\"]').click()","wait:2500"]),
 'p4f':(1440,900,["document.querySelector('#clear').click()","document.querySelector('[data-cam=front]').click()","document.querySelector('[data-peel=\"4\"]').click()","wait:2500"]),
 'p0b':(1440,900,["document.querySelector('#clear').click()","document.querySelector('[data-cam=back]').click()","document.querySelector('#mlabels').click()","wait:2500"]),
 'p1b':(1440,900,["document.querySelector('#clear').click()","document.querySelector('[data-cam=back]').click()","document.querySelector('[data-peel=\"1\"]').click()","wait:2500"]),
 'p2b':(1440,900,["document.querySelector('#clear').click()","document.querySelector('[data-cam=back]').click()","document.querySelector('#ghostrm').click()","document.querySelector('[data-peel=\"2\"]').click()","wait:2500"]),
 'sart':(1440,900,["document.querySelector('#clear').click()","document.querySelector('#t-mus').click()","window.__app.isolateRow('sartorius')","wait:2500"]),
 'serr':(1440,900,["document.querySelector('#clear').click()","document.querySelector('#t-mus').click()","(()=>{const i=document.querySelector('#mfind');i.value='serratus';i.dispatchEvent(new Event('input'))})()","document.querySelector('.mrow[data-r=serratus-anterior] .mname').click()","wait:2500"]),
 'mus390':(390,844,["document.querySelector('#clear').click()","document.querySelector('#t-mus').click()","(()=>{const i=document.querySelector('#mfind');i.value='soraitos';i.dispatchEvent(new Event('input'))})()","document.querySelector('[data-peel=\"1\"]').click()","wait:2000"]),
 'pit':(1000,800,["document.querySelector('#clear').click()","window.__fly(0.17,1.25,0.06, 0.55,0.05,0.35)","wait:800"]),
 'pitskin':(1000,800,["document.querySelector('#clear').click()","(()=>{const a=window.__app;Object.assign(a.S.layers,{bone:false});a.S.peel=4;a.S.ghostRemoved=false;a.S.skinOp=0.6;a.applyAll(true)})()","window.__fly(0.17,1.2,0.06, 0.65,0.05,0.45)","wait:800"]),
 'w1280':(1280,800,[]),
 'focusm':(1440,900,["document.querySelector('#clear').click()","document.querySelector('#t-mus').click()","document.querySelector('.mrow[data-r=gluteus-medius] .foc').click()","wait:9000"]),
 'p2lab':(1440,900,["document.querySelector('#clear').click()","document.querySelector('#mlabels').click()","window.__app.setPeel(2)","wait:12000"]),
 'all':(1440,900,["document.querySelector('#all').click()","wait:1600"]),
}
async def main():
    names=sys.argv[1].split(',')
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        for nm in names:
            w,h,acts=SC[nm]
            pg = await b.new_page(viewport={'width':w,'height':h})
            logs=[]
            pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type in ('error','warning') and 'GPU stall' not in m.text else None)
            pg.on('pageerror', lambda e: logs.append(f'PAGEERROR {e}'))
            await pg.goto('http://localhost:8765/index.html'+(sys.argv[2] if len(sys.argv)>2 else ''))
            await pg.wait_for_function('window.READY===true || window.FAIL', timeout=180000)
            await pg.evaluate('window.__still=true')
            await pg.wait_for_timeout(1200)
            for a in acts:
                if a.startswith('wait:'): await pg.wait_for_timeout(int(a[5:]))
                else: await pg.evaluate(a); await pg.wait_for_timeout(200)
            await pg.wait_for_timeout(1500)
            await pg.screenshot(path=f'shots/sh_{nm}.png', full_page=(nm in ('mobile','mus390')))
            print(nm, 'ok', '; '.join(logs)[:600])
            await pg.close()
        await b.close()
asyncio.run(main())
