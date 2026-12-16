/** 键鼠输入与指针锁定管理 */
export class Input {
  private keys = new Set<string>()
  private justPressed = new Set<string>()
  private mouseLeft = false
  private mouseRight = false
  private deltaX = 0
  private deltaY = 0
  locked = false

  onLockChange?: (locked: boolean) => void
  onFirstGesture?: () => void

  private handlers: Array<{ target: EventTarget; type: string; fn: EventListener }> = []

  constructor(private canvas: HTMLElement) {
    this.on(window, 'keydown', (e) => this.handleKeyDown(e as KeyboardEvent))
    this.on(window, 'keyup', (e) => {
      this.keys.delete((e as KeyboardEvent).code)
    })
    this.on(window, 'blur', () => this.clearAll())
    this.on(document, 'mousemove', (e) => this.handleMouseMove(e as MouseEvent))
    this.on(document, 'mousedown', (e) => this.handleMouseDown(e as MouseEvent))
    this.on(document, 'mouseup', (e) => this.handleMouseUp(e as MouseEvent))
    this.on(document, 'contextmenu', (e) => {
      if (this.locked) e.preventDefault()
    })
    this.on(document, 'pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas
      this.locked = locked
      if (!locked) {
        this.mouseLeft = false
        this.mouseRight = false
      }
      this.onLockChange?.(locked)
    })
    this.on(canvas, 'mousedown', () => {
      this.onFirstGesture?.()
    })
  }

  private on(target: EventTarget, type: string, fn: EventListener) {
    target.addEventListener(type, fn)
    this.handlers.push({ target, type, fn })
  }

  private handleKeyDown(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement | null)?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
    if (e.code === 'Space' && this.locked) e.preventDefault()
    if (!e.repeat) this.justPressed.add(e.code)
    this.keys.add(e.code)
  }

  private handleMouseMove(e: MouseEvent) {
    if (!this.locked) return
    this.deltaX += e.movementX
    this.deltaY += e.movementY
  }

  private handleMouseDown(e: MouseEvent) {
    this.onFirstGesture?.()
    if (!this.locked) return
    if (e.button === 0) this.mouseLeft = true
    if (e.button === 2) this.mouseRight = true
  }

  private handleMouseUp(e: MouseEvent) {
    if (e.button === 0) this.mouseLeft = false
    if (e.button === 2) this.mouseRight = false
  }

  private clearAll() {
    this.keys.clear()
    this.justPressed.clear()
    this.mouseLeft = false
    this.mouseRight = false
  }

  isDown(code: string) {
    return this.keys.has(code)
  }

  wasPressed(code: string) {
    return this.justPressed.has(code)
  }

  get fireHeld() {
    return this.mouseLeft
  }

  get aimHeld() {
    return this.mouseRight
  }

  consumeDelta() {
    const d = { x: this.deltaX, y: this.deltaY }
    this.deltaX = 0
    this.deltaY = 0
    return d
  }

  endFrame() {
    this.justPressed.clear()
  }

  requestLock() {
    try {
      const result = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined
      if (result && typeof result.catch === 'function') {
        result.catch(() => undefined)
      }
    } catch {
      // 某些环境不支持指针锁定
    }
  }

  exitLock() {
    if (document.pointerLockElement) document.exitPointerLock()
  }

  dispose() {
    for (const h of this.handlers) h.target.removeEventListener(h.type, h.fn)
    this.handlers = []
  }
}
