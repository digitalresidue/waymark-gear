import { test, expect, Browser } from '@playwright/test';

import { testRoot, openExplore } from './utils';

// Gear specs: a tent's pitch and size, a quilt's ratings... from the import
// sheet or the owner's editor, shown on gear pages, filterable in the API.

const url = (p: string) => new URL(p, testRoot).toString();

async function owner(browser: Browser, workerIndex: number) {
    const page = await (await browser.newContext()).newPage();
    const username = `wge2eowner${workerIndex}`;
    const r = await page.request.post(url('/register'), { data: { username, email: `${username}@example.com`, password: 'testtest' } });
    if (r.status() !== 200) expect((await page.request.post(url('/signin'), { data: { username, password: 'testtest' } })).status()).toBe(200);
    return page;
}

test('specs from the import sheet: stored, filterable, on the gear page, editable', async ({ browser }, testInfo) => {
    test.setTimeout(90000);
    const page = await owner(browser, testInfo.workerIndex);
    const tag = `sp${Date.now().toString(36)}`;
    const head = 'sku,name,brand,category,weight,unit,status,capacity,pitch,trail_weight,double_wall,vestibules,floor_length,packed_size,temp_comfort,temp_limit,insulation,fill_power,footbox,rds';
    const csv = [
        head,
        `${tag}-t,Spec tent ${tag},Trailco,Tent,26,oz,published,2P,Semi Freestanding,26 oz,yes,2,84 in,18 x 5 x 5 in,,,,,,`,
        `${tag}-f,Free tent ${tag},Trailco,Tents,40,oz,published,1P,Freestanding,40 oz,yes,1,,,,,,,,`,
        `${tag}-q,Spec quilt ${tag},Trailco,Top Quilt,21,oz,published,,,,,,,,30F,20F,Down,850,Zipper,yes`,
        `${tag}-x,Bad quilt ${tag},Trailco,Top Quilt,21,oz,published,,,,,,,,toasty,,,,,`,
    ].join('\n');
    const plan = await (await page.request.post(url('/api/admin/catalog/import/preview'), { data: { csv } })).json();
    expect(plan.summary).toMatchObject({ new: 3, error: 1 });
    expect(JSON.stringify(plan.rows.find((r: { action: string }) => r.action === 'error').errors)).toContain('Comfort rating');
    expect((await page.request.post(url('/api/admin/catalog/import/apply'), { data: { csv } })).ok()).toBe(true);

    const find = async (name: string) => (await (await page.request.get(url(`/api/admin/catalog?q=${encodeURIComponent(name)}`))).json()).items[0];
    const tent = await find(`Spec tent ${tag}`);
    expect(tent.specs).toMatchObject({ capacity: '2p', pitch: 'semi_freestanding', double_wall: true, vestibules: 2, floor_length: 213.4, packed_size: [45.7, 12.7, 12.7] });
    // Quilt-only columns on a tent's row are ignored.
    expect(tent.specs.temp_comfort).toBeUndefined();
    const quilt = await find(`Spec quilt ${tag}`);
    expect(quilt.specs).toMatchObject({ temp_comfort: -1.1, temp_limit: -6.7, insulation: 'down', fill_power: 850, footbox: 'zippered', rds: 'yes' });

    // Filters, in either unit.
    const names = async (q: string) => (await (await page.request.get(url(`/api/catalog?q=${tag}&${q}`))).json()).items.map((i: { name: string }) => i.name).sort();
    expect(await names('spec_pitch=freestanding,semi-freestanding')).toEqual([`Free tent ${tag}`, `Spec tent ${tag}`]);
    expect(await names('spec_pitch=freestanding')).toEqual([`Free tent ${tag}`]);
    expect(await names('spec_trail_weight_max=2lb')).toEqual([`Spec tent ${tag}`]);
    expect(await names('spec_temp_limit_max=-5C')).toEqual([`Spec quilt ${tag}`]);
    expect(await names('spec_fill_power_min=800')).toEqual([`Spec quilt ${tag}`]);
    expect(await names('spec_double_wall=yes')).toEqual([`Free tent ${tag}`, `Spec tent ${tag}`]);

    // The gear page.
    // In the reader's units only.
    const metric = await (await browser.newContext({ locale: 'de-DE' })).newPage();
    await metric.goto(url(`/g/${quilt.id}`));
    await expect(metric.getByTestId('gear-specs').locator('[data-spec="temp_comfort"] dd')).toHaveText('−1°C');
    await metric.context().close();
    const visitor = await (await browser.newContext({ locale: 'en-US' })).newPage();
    await visitor.goto(url(`/g/${quilt.id}`));
    const specs = visitor.getByTestId('gear-specs');
    await expect(specs.locator('[data-spec="temp_comfort"] dd')).toHaveText('30°F');
    await expect(specs.locator('[data-spec="fill_power"] dd')).toHaveText('850 fill');
    await expect(specs.locator('[data-spec="footbox"] dd')).toHaveText('Zippered');

    // Export carries them back out as typed values.
    const exported = await (await page.request.get(url('/api/admin/catalog/export.csv'))).text();
    expect(exported.split('\n')[0]).toContain(',capacity,pitch,');
    expect(exported).toContain('Semi-freestanding');

    // The owner's editor: the tent's specs, changed and saved.
    await page.goto(url('/owner/catalog'));
    await page.getByPlaceholder('Search name, brand, SKU').fill(`Spec tent ${tag}`);
    await page.getByRole('button', { name: `Edit Spec tent ${tag}`, exact: true }).click();
    const editor = page.getByTestId('catalog-specs');
    await expect(editor).toContainText('Tent specs');
    await expect(page.getByTestId('spec-pitch')).toHaveValue('Semi-freestanding');
    await expect(page.getByTestId('spec-floor_length')).toHaveValue('84 in');
    await page.getByTestId('spec-pitch').selectOption('Trekking pole');
    await page.getByTestId('spec-peak_height').fill('120 cm');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText(`Saved “Spec tent ${tag}”`)).toBeVisible();
    expect((await find(`Spec tent ${tag}`)).specs).toMatchObject({ pitch: 'trekking_pole', peak_height: 120, capacity: '2p' });

    // A category without specs says which ones have them.
    await page.getByRole('button', { name: `Edit Spec tent ${tag}`, exact: true }).click();
    await page.getByTestId('field-category').fill('Cooking');
    await expect(page.getByTestId('catalog-specs-none')).toContainText('Specs come with these categories');
    await visitor.context().close();
});

test('lights, power banks and pack fit: from the sheet, side by side on /compare, kept by swaps', async ({ browser }, testInfo) => {
    test.setTimeout(90000);
    const page = await owner(browser, testInfo.workerIndex);
    const tag = `sq${Date.now().toString(36)}`;
    const head = 'sku,name,brand,category,weight,unit,status,lumens,runtime,battery,charge_port,capacity_mah,output_w,gender,hip_belt';
    const csv = [
        head,
        `${tag}-h1,Bright lamp ${tag},Trailco,Headlamp,3,oz,published,400 lumens,40 h,Rechargeable,USB-C,,,,`,
        `${tag}-h2,Dim lamp ${tag},Trailco,Headlamp,2,oz,published,250,120 hours,AAA,none,,,,`,
        `${tag}-p1,Old power bank ${tag},Heavyco,Power Bank,10,oz,published,,,,,"10,000 mAh",18 W,,`,
        `${tag}-p2,Light power bank ${tag},Trailco,Power Bank,6,oz,published,,,,,10000,20,,`,
        `${tag}-p3,Small power bank ${tag},Trailco,Power Bank,4,oz,published,,,,,5000 mAh,10,,`,
        `${tag}-k,Fit pack ${tag},Trailco,Backpack,20,oz,published,,,,,,,Women's,Removable`,
    ].join('\n');
    const plan = await (await page.request.post(url('/api/admin/catalog/import/preview'), { data: { csv } })).json();
    expect(plan.summary).toMatchObject({ new: 6, error: 0 });
    expect((await page.request.post(url('/api/admin/catalog/import/apply'), { data: { csv } })).ok()).toBe(true);
    const find = async (name: string) => (await (await page.request.get(url(`/api/admin/catalog?q=${encodeURIComponent(name)}`))).json()).items[0];
    const bright = await find(`Bright lamp ${tag}`);
    const dim = await find(`Dim lamp ${tag}`);
    expect(bright.specs).toMatchObject({ lumens: 400, runtime: 40, battery: 'built_in', charge_port: 'usb_c' });
    expect((await find(`Old power bank ${tag}`)).specs).toMatchObject({ capacity_mah: 10000, output_w: 18 });
    expect((await find(`Fit pack ${tag}`)).specs).toMatchObject({ gender: 'womens', hip_belt: 'removable' });

    // The gear page.
    await page.goto(url(`/g/${bright.id}`));
    await expect(page.getByTestId('gear-specs').locator('[data-spec="lumens"] dd')).toHaveText('400 lm');
    await expect(page.getByTestId('gear-specs').locator('[data-spec="battery"] dd')).toHaveText('Built-in rechargeable');

    // Side by side: the brighter lamp and the longer runtime marked best.
    await page.goto(url(`/compare?ids=${bright.id},${dim.id}`));
    const row = (key: string) => page.locator(`[data-testid="compare-spec"][data-key="${key}"] td`);
    await expect(row('lumens')).toHaveText(['400 lm best', '250 lm']);
    await expect(row('runtime')).toHaveText(['40 h', '120 h best']);
    await expect(row('battery')).toHaveText(['Built-in rechargeable', 'AAA']);
    await expect(row('charge_port')).toHaveText(['USB-C', 'None']);

    // The gear check: a lighter power bank with the same capacity, never one
    // with half of it.
    const list = (await page.request.post(url('/api/insights'), { data: { items: [
        { name: `Old power bank ${tag}`, category: 'Power Bank', weightMg: 283495, catalogId: (await find(`Old power bank ${tag}`)).id },
    ] } }));
    expect(list.ok()).toBe(true);
    const alts = (await list.json()).alternatives.flatMap((a: { options: { name: string }[] }) => a.options.map((o) => o.name));
    expect(alts).toContain(`Light power bank ${tag}`);
    expect(alts).not.toContain(`Small power bank ${tag}`);
});

test('hammocks: from the sheet, on the gear page, and their own filters in Shelter', async ({ browser, page }, testInfo) => {
    const ownerPage = await owner(browser, testInfo.workerIndex);
    const tag = `hm${Date.now().toString(36)}`;
    const csv = [
        'sku,name,brand,category,weight,unit,status,hammock_length,hammock_width,hammock_shape,lay_direction,bug_net,ridgeline,hammock_layers,wide,fabric',
        `${tag}-1,Asym hammock ${tag},Trailco,Hammock,20,oz,published,11 ft,60 in,Asymmetrical,Head left,yes,yes,Double,no,1.0 Hexon`,
        `${tag}-2,Gathered hammock ${tag},Trailco,Hammock,14,oz,published,10 ft,58,Symmetrical,,no,yes,single,no,1.0 Hexon`,
        `${tag}-3,Pole tent ${tag},Trailco,Tent,28,oz,published,,,,,,,,,`,
    ].join('\n');
    const plan = await (await ownerPage.request.post(url('/api/admin/catalog/import/preview'), { data: { csv } })).json();
    expect(plan.summary).toMatchObject({ new: 3, error: 0 });
    expect((await ownerPage.request.post(url('/api/admin/catalog/import/apply'), { data: { csv } })).ok()).toBe(true);
    const asym = (await (await ownerPage.request.get(url(`/api/admin/catalog?q=${encodeURIComponent(`Asym hammock ${tag}`)}`))).json()).items[0];
    expect(asym.specs).toMatchObject({ hammock_shape: 'asymmetrical', lay_direction: 'head_left', bug_net: true, ridgeline: true, hammock_layers: 'double', wide: false });

    await page.goto(url(`/g/${asym.id}`));
    const specs = page.getByTestId('gear-specs');
    await expect(specs.locator('[data-spec="hammock_length"] dd')).toContainText('11 ft');
    await expect(specs.locator('[data-spec="lay_direction"] dd')).toHaveText('Head left, foot right');
    await expect(specs.locator('[data-spec="bug_net"] dd')).toHaveText('Yes');

    // Explore → Shelter: hammock filters.
    await openExplore(page, url('/explore/shelter'));
    await expect(page.getByTestId('filter-hammock_shape')).toBeVisible();
    await expect(page.getByTestId('filter-bug_net')).toBeVisible();
    await page.locator('input[name="cat"][value="hammock"]').check();
    await page.getByTestId('filter-hammock_shape').locator('input[value="asymmetrical"]').check();
    await expect(page.getByTestId('explore-item').filter({ visible: true }).filter({ hasText: tag })).toHaveText([new RegExp(`Asym hammock ${tag}`)]);
    await ownerPage.context().close();
});

test('tarps: length in feet and inches, shape, material and the yes/no features', async ({ browser, page }, testInfo) => {
    const ownerPage = await owner(browser, testInfo.workerIndex);
    const tag = `tp${Date.now().toString(36)}`;
    const csv = [
        'sku,name,brand,category,weight,unit,status,tarp_length,tarp_shape,wide,tarp_material,side_pullouts,bonded,seam_sealed,doors',
        `${tag}-1,Winter tarp ${tag},Trailco,Tarp,19,oz,published,"11' 6""",Winter,yes,DCF,yes,yes,yes,yes`,
        `${tag}-2,Hex tarp ${tag},Trailco,Hammock Tarp,12,oz,published,11 ft,Hex,no,Silpoly,yes,no,yes,no`,
    ].join('\n');
    const plan = await (await ownerPage.request.post(url('/api/admin/catalog/import/preview'), { data: { csv } })).json();
    expect(plan.summary).toMatchObject({ new: 2, error: 0 });
    expect((await ownerPage.request.post(url('/api/admin/catalog/import/apply'), { data: { csv } })).ok()).toBe(true);
    const winter = (await (await ownerPage.request.get(url(`/api/admin/catalog?q=${encodeURIComponent(`Winter tarp ${tag}`)}`))).json()).items[0];
    expect(winter.specs).toMatchObject({ tarp_length: 350.5, tarp_shape: 'winter', wide: true, tarp_material: 'dcf', side_pullouts: true, bonded: true, seam_sealed: true, doors: true });

    await page.goto(url(`/g/${winter.id}`));
    const specs = page.getByTestId('gear-specs');
    await expect(specs.locator('[data-spec="tarp_length"] dd')).toContainText('11 ft 6 in');
    await expect(specs.locator('[data-spec="tarp_material"] dd')).toHaveText('Dyneema (DCF)');
    await expect(specs.locator('[data-spec="doors"] dd')).toHaveText('Yes');

    // Explore → Shelter: tarps with doors.
    await openExplore(page, url('/explore/shelter'));
    await page.locator('input[name="cat"][value="tarp"]').check();
    await page.getByTestId('filter-doors').locator('input[value="true"]').check();
    await expect(page.getByTestId('explore-item').filter({ visible: true }).filter({ hasText: tag })).toHaveText([new RegExp(`Winter tarp ${tag}`)]);
    await ownerPage.context().close();
});

test('fit and sizes: every type says who it fits; packs their torso and hip belt, clothes their size', async ({ browser, page }, testInfo) => {
    const ownerPage = await owner(browser, testInfo.workerIndex);
    const tag = `fs${Date.now().toString(36)}`;
    const csv = [
        'sku,name,brand,category,weight,unit,status,gender,size,torso_size,hipbelt_size,shoe_size,bag_length',
        `${tag}-1,Wool sock ${tag},${tag},Socks,2,oz,published,Women's,Medium,,,,`,
        `${tag}-2,Thick sock ${tag},${tag},Socks,3,oz,published,Unisex,XL,,,,`,
        `${tag}-3,Trail pack ${tag},${tag},Backpack,30,oz,published,Men's,,Large,M,,`,
        `${tag}-4,Light stove ${tag},${tag},Stove,3,oz,published,Unisex,,,,,`,
        `${tag}-5,Runner ${tag},${tag},Trail Runners,20,oz,published,Women's,,,,8.5,`,
        `${tag}-6,Long quilt ${tag},${tag},Top Quilt,20,oz,published,Unisex,,,,,Long`,
    ].join('\n');
    const plan = await (await ownerPage.request.post(url('/api/admin/catalog/import/preview'), { data: { csv } })).json();
    expect(plan.summary).toMatchObject({ new: 6, error: 0 });
    expect((await ownerPage.request.post(url('/api/admin/catalog/import/apply'), { data: { csv } })).ok()).toBe(true);
    const find = async (name: string) => (await (await ownerPage.request.get(url(`/api/admin/catalog?q=${encodeURIComponent(name)}`))).json()).items[0];
    expect((await find(`Wool sock ${tag}`)).specs).toMatchObject({ gender: 'womens', size: 'm' });
    const pack = await find(`Trail pack ${tag}`);
    expect(pack.specs).toMatchObject({ gender: 'mens', torso_size: 'l', hipbelt_size: 'm' });
    expect((await find(`Light stove ${tag}`)).specs).toMatchObject({ gender: 'unisex' });
    expect((await find(`Long quilt ${tag}`)).specs).toMatchObject({ bag_length: 'long' });

    await page.goto(url(`/g/${pack.id}`));
    const specs = page.getByTestId('gear-specs');
    await expect(specs.locator('[data-spec="gender"] dd')).toHaveText("Men's");
    await expect(specs.locator('[data-spec="torso_size"] dd')).toHaveText('L');
    await expect(specs.locator('[data-spec="hipbelt_size"] dd')).toHaveText('M');

    // Explore → Clothing: the socks filter by fit and size.
    await openExplore(page, url(`/explore/clothing?brand=${tag}`));
    await page.getByTestId('filter-size').locator('input[value="xl"]').check();
    await expect(page.getByTestId('explore-item').filter({ visible: true })).toHaveText([new RegExp(`Thick sock ${tag}`)]);
    await page.getByTestId('filter-size').locator('input[value="xl"]').uncheck();
    await page.getByTestId('filter-gender').locator('input[value="womens"]').check();
    await expect(page.getByTestId('explore-item').filter({ visible: true })).toHaveText([new RegExp(`Wool sock ${tag}`)]);
    await ownerPage.context().close();
});

test('power banks: rated energy, input profiles and two outputs, from the sheet and the editor chips, filterable', async ({ browser }, testInfo) => {
    test.setTimeout(90000);
    const page = await owner(browser, testInfo.workerIndex);
    const tag = `pb${Date.now().toString(36)}`;
    const head = 'sku,name,brand,category,weight,unit,status,capacity_mah,energy_wh,input_ports,input_modes,input_w,out1_port,out1_modes,out1_w,out2_port,out2_modes,out2_w';
    const csv = [
        head,
        `${tag}-1,Fast bank ${tag},Trailco,Battery Bank,7,oz,published,10000,38.5 Wh,USB-C,USB-C 5V-3A; 9V-2A; 12V-1.5A,18 W,USB-C,5V 3A; 9V 3A; 15V 3A; 20V 2.25A; PPS 3.3-11V 3A,45,USB-A,5V 2.4A,12`,
        `${tag}-2,Slow bank ${tag},Trailco,Power Bank,5,oz,published,5000,18.5 Wh,USB-C;Micro-USB,5V 2A,10 W,USB-A,5V 2.1A,10.5,,,`,
        `${tag}-x,Bad bank ${tag},Trailco,Power Bank,5,oz,published,,,,7V 2A,,,,,,,`,
    ].join('\n');
    const plan = await (await page.request.post(url('/api/admin/catalog/import/preview'), { data: { csv } })).json();
    expect(plan.summary).toMatchObject({ new: 2, error: 1 });
    expect((await page.request.post(url('/api/admin/catalog/import/apply'), { data: { csv } })).ok()).toBe(true);
    const find = async (name: string) => (await (await page.request.get(url(`/api/admin/catalog?q=${encodeURIComponent(name)}`))).json()).items[0];
    const fast = await find(`Fast bank ${tag}`);
    expect(fast.specs).toMatchObject({
        energy_wh: 38.5, input_ports: ['usb_c'], input_modes: ['5v3a', '9v2a', '12v1.5a'], input_w: 18,
        out1_port: 'usb_c', out1_modes: ['5v3a', '9v3a', '15v3a', '20v2.25a', 'pps_11v3a'], out1_w: 45, out2_port: 'usb_a', out2_modes: ['5v2.4a'],
    });

    // Filters: any of the profiles picked.
    const names = async (q: string) => (await (await page.request.get(url(`/api/catalog?q=${tag}&${q}`))).json()).items.map((i: { name: string }) => i.name).sort();
    expect(await names('spec_input_modes=9V 2A')).toEqual([`Fast bank ${tag}`]);
    expect(await names('spec_input_modes=9v2a,5v2a')).toEqual([`Fast bank ${tag}`, `Slow bank ${tag}`]);
    expect(await names('spec_input_ports=micro_usb')).toEqual([`Slow bank ${tag}`]);

    // The gear page.
    await page.goto(url(`/g/${fast.id}`));
    const specs = page.getByTestId('gear-specs');
    await expect(specs.locator('[data-spec="energy_wh"] dd')).toHaveText('38.5 Wh');
    await expect(specs.locator('[data-spec="input_modes"] dd')).toHaveText('5V 3A (15W), 9V 2A (18W), 12V 1.5A (18W)');
    await expect(specs.locator('[data-spec="out2_modes"] dd')).toHaveText('5V 2.4A (12W)');

    // The editor: profiles as chips to tick.
    await page.goto(url('/owner/catalog'));
    await page.getByPlaceholder('Search name, brand, SKU').fill(`Slow bank ${tag}`);
    await page.getByRole('button', { name: `Edit Slow bank ${tag}`, exact: true }).click();
    await expect(page.getByTestId('spec-input_modes-5v2a')).toBeChecked();
    await page.getByTestId('spec-input_modes').getByText('5V 3A (15W)').click();
    await page.getByTestId('spec-input_modes').getByText('5V 2A (10W)').click();
    await page.getByTestId('spec-out1_modes').getByText('5V 2.4A (12W)').click();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText(`Saved “Slow bank ${tag}”`)).toBeVisible();
    expect((await find(`Slow bank ${tag}`)).specs).toMatchObject({ input_modes: ['5v3a'], out1_modes: ['5v2.1a', '5v2.4a'], input_ports: ['usb_c', 'micro_usb'] });
});
