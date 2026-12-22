"""T18 UI 验证：截取 Nova IDE (localhost:1420) 的 Sameko 风格改版。"""
from playwright.sync_api import sync_playwright

OUT = r"c:\IDE\.t18-shots"

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    page.goto("http://localhost:1420")
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(2500)
    page.screenshot(path=f"{OUT}/1-main.png")

    # 菜单下拉（运行）
    page.click("text=运行")
    page.wait_for_timeout(600)
    page.screenshot(path=f"{OUT}/2-menu-run.png")
    page.keyboard.press("Escape")
    page.mouse.click(700, 500)  # 关闭菜单
    page.wait_for_timeout(300)

    # 设置面板（侧栏切换）
    page.click('button[title="设置"]')
    page.wait_for_timeout(1500)
    page.screenshot(path=f"{OUT}/3-settings.png")

    # 快捷键 tab
    page.click("text=快捷键")
    page.wait_for_timeout(600)
    page.screenshot(path=f"{OUT}/4-keys.png")

    # 控制台错误收集
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.reload()
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(1500)
    print("console errors:", errors[:10])
    browser.close()
print("done")
