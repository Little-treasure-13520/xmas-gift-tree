import * as THREE from 'three';
import { gsap } from 'gsap';
import { clamp } from '../utils/math.js';

/**
 * 相机轨道装置
 * - 球坐标（theta 水平角 / phi 俯仰角 / radius 距离）绕圣诞树
 * - 支持拖拽惯性、鼠标滚轮与双指缩放、GSAP 电影运镜
 */
export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.target = new THREE.Vector3(0, 4.6, 0);
    this.current = { theta: 0.18, phi: 1.34, radius: 19, targetY: 4.6 };
    this.goal = { ...this.current };
    this.velocity = { theta: 0, phi: 0 };
    this.dragging = false;
    this.damping = 5.2;
    this.control = {
      enabled: false,
      minRadius: 9.5,
      maxRadius: 30,
      minPhi: 0.82,
      maxPhi: 1.66,
    };
    this.tween = null;
    this.defaults = { theta: 0.16, phi: 1.34, radius: 19, targetY: 4.9 };
    this.aspect = 1;
    this.fov = 42;
  }

  /** 根据屏幕比例计算合适的默认距离，保证树在手机竖屏也完整可见 */
  updateDefaults(aspect, preferRadius = null) {
    this.aspect = aspect;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(this.fov / 2));
    // 水平方向需要容纳树宽 + 礼物盒 + 留白
    const horizontalFit = 4.35 / (tanHalf * Math.max(0.3, aspect));
    // 垂直方向容纳树高、星顶与地面礼物
    const verticalFit = 5.9 / tanHalf;
    const radius = Math.max(verticalFit * 0.92, horizontalFit * 0.94);
    this.defaults.radius = Math.min(30, Math.max(14.5, radius)) + 0.45;
    if (preferRadius) this.defaults.radius = Math.max(this.defaults.radius, preferRadius);
  }

  jumpTo(params = {}) {
    Object.assign(this.goal, params);
    Object.assign(this.current, this.goal);
    this.velocity.theta = 0;
    this.velocity.phi = 0;
  }

  /** 用 GSAP 平滑运镜到目标机位 */
  moveTo(params = {}, { duration = 1.8, ease = 'power2.inOut', delay = 0, onComplete } = {}) {
    if (this.tween) this.tween.kill();
    const targets = {};
    Object.keys(params).forEach((k) => {
      if (this.goal[k] !== undefined) {
        targets[k] = params[k];
      }
    });
    if (delay > 0) {
      return gsap.to(this.goal, {
        ...targets,
        duration,
        delay,
        ease,
        overwrite: true,
        onStart: () => {
          this.velocity.theta = 0;
          this.velocity.phi = 0;
        },
        onComplete,
      });
    }
    this.velocity.theta = 0;
    this.velocity.phi = 0;
    this.tween = gsap.to(this.goal, {
      ...targets,
      duration,
      ease,
      overwrite: true,
      onComplete: () => {
        this.tween = null;
        if (onComplete) onComplete();
      },
    });
    return this.tween;
  }

  stopTween() {
    if (this.tween) {
      this.tween.kill();
      this.tween = null;
    }
  }

  /** 拖拽旋转（dx, dy 为 CSS 像素） */
  drag(dx, dy) {
    if (!this.control.enabled) return;
    this.stopTween();
    const k = 0.0042;
    this.goal.theta -= dx * k;
    this.goal.phi = clamp(this.goal.phi - dy * k * 0.72, this.control.minPhi, this.control.maxPhi);
    this.velocity.theta = -dx * k * 28;
    this.velocity.phi = -dy * k * 18;
  }

  endDrag() {
    this.velocity.theta = clamp(this.velocity.theta, -4.5, 4.5);
    this.velocity.phi = clamp(this.velocity.phi, -1.4, 1.4);
  }

  /** 缩放：delta 为缩放比例变化，例如 0.1 表示拉远 10% */
  zoom(delta) {
    if (!this.control.enabled) return;
    this.stopTween();
    this.goal.radius = clamp(
      this.goal.radius * (1 + delta),
      this.control.minRadius,
      this.control.maxRadius
    );
  }

  /** 稍微自动环绕（结局 / 空闲时使用） */
  orbit(deltaTheta) {
    if (!this.control.enabled) return;
    this.goal.theta += deltaTheta;
  }

  update(dt) {
    // 惯性
    if (!this.dragging && this.control.enabled) {
      if (Math.abs(this.velocity.theta) > 1e-4 || Math.abs(this.velocity.phi) > 1e-4) {
        this.goal.theta += this.velocity.theta * dt;
        this.goal.phi = clamp(
          this.goal.phi + this.velocity.phi * dt,
          this.control.minPhi,
          this.control.maxPhi
        );
        const decay = Math.exp(-dt * 2.2);
        this.velocity.theta *= decay;
        this.velocity.phi *= decay;
      }
    }
    // 当前机位平滑追随目标
    const k = 1 - Math.exp(-dt * this.damping);
    this.current.theta += (this.goal.theta - this.current.theta) * k;
    this.current.phi += (this.goal.phi - this.current.phi) * k;
    this.current.radius += (this.goal.radius - this.current.radius) * k;
    this.current.targetY += (this.goal.targetY - this.current.targetY) * k;

    const { theta, phi, radius, targetY } = this.current;
    this.target.set(0, targetY, 0);
    const sinPhi = Math.sin(phi);
    this.camera.position.set(
      radius * sinPhi * Math.sin(theta),
      targetY + radius * Math.cos(phi),
      radius * sinPhi * Math.cos(theta)
    );
    this.camera.lookAt(this.target);
  }

  /** 当前相机到某点的方向单位向量（用于判断朝向等） */
  get azimuth() {
    return this.current.theta;
  }
}
