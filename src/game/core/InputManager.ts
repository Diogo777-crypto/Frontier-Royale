export class InputManager {
  public keys: Record<string, boolean> = {};
  public justPressed: Record<string, boolean> = {};
  public mouseDeltaX = 0;
  public mouseDeltaY = 0;
  public leftMouseDown = false;
  public leftMouseJustPressed = false;
  public rightMouseDown = false;
  public rightMouseJustPressed = false;
  public pointerLocked = false;
  public uiBlocksInput = false;

  private canvas: HTMLElement | null = null;
  private onPointerLockChangeCb?: (locked: boolean) => void;

  private handleKeyDown = (e: KeyboardEvent) => {
    if (
      e.code === 'Tab' ||
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown'
    ) {
      if (!this.uiBlocksInput || e.code === 'Tab') {
        e.preventDefault();
      }
    }
    if (!this.keys[e.code]) {
      this.justPressed[e.code] = true;
    }
    this.keys[e.code] = true;
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
  };

  private handleMouseMove = (e: MouseEvent) => {
    if (!this.pointerLocked || this.uiBlocksInput) return;
    this.mouseDeltaX += e.movementX || 0;
    this.mouseDeltaY += e.movementY || 0;
  };

  private handleMouseDown = (e: MouseEvent) => {
    if (this.uiBlocksInput) return;
    if (e.button === 0) {
      if (!this.leftMouseDown) this.leftMouseJustPressed = true;
      this.leftMouseDown = true;
    } else if (e.button === 2) {
      if (!this.rightMouseDown) this.rightMouseJustPressed = true;
      this.rightMouseDown = true;
    }
  };

  private handleMouseUp = (e: MouseEvent) => {
    if (e.button === 0) this.leftMouseDown = false;
    else if (e.button === 2) this.rightMouseDown = false;
  };

  private handlePointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.canvas;
    if (!this.pointerLocked) {
      this.leftMouseDown = false;
      this.rightMouseDown = false;
    }
    this.onPointerLockChangeCb?.(this.pointerLocked);
  };

  private handleContextMenu = (e: MouseEvent) => {
    if (this.pointerLocked) e.preventDefault();
  };

  public attach(canvas: HTMLElement, onLockChange?: (locked: boolean) => void): void {
    this.canvas = canvas;
    this.onPointerLockChangeCb = onLockChange;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    canvas.addEventListener('contextmenu', this.handleContextMenu);
  }

  public detach(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    if (this.canvas) {
      this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    }
  }

  public requestPointerLock(): void {
    if (!this.canvas || this.uiBlocksInput) return;
    try {
      this.canvas.requestPointerLock();
    } catch (err) {
      console.warn('Pointer lock request rejected:', err);
    }
  }

  public exitPointerLock(): void {
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch (err) {
        console.warn('Exit pointer lock warning:', err);
      }
    }
  }

  public consumeJustPressed(code: string): boolean {
    if (this.justPressed[code]) {
      this.justPressed[code] = false;
      return true;
    }
    return false;
  }

  public endFrame(): void {
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    this.leftMouseJustPressed = false;
    this.rightMouseJustPressed = false;
    for (const k in this.justPressed) {
      this.justPressed[k] = false;
    }
  }

  public isDown(code: string): boolean {
    return !this.uiBlocksInput && !!this.keys[code];
  }
}
