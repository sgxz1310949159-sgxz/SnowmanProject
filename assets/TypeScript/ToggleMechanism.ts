import { _decorator, Component, Node } from 'cc';
const { ccclass, property } = _decorator;

@ccclass('ToggleMechanism')
export class ToggleMechanism extends Component {

    @property([Node])
    public triggerPlates: Node[] = [];

    // 💡 初始状态的节点 (例如：红色初始是挡路的 red_body，黄色初始是不挡路的 yellow_head)
    @property(Node)
    public defaultStateNode: Node | null = null;

    // 💡 激活状态的节点 (例如：红色激活是降下的 red_head，黄色激活是伸出的 yellow_body)
    @property(Node)
    public activatedStateNode: Node | null = null;

    private plateStates: Map<string, boolean> = new Map();

    start() {
        this.triggerPlates.forEach(plate => {
            this.plateStates.set(plate.uuid, false);
            plate.on('plate_state_changed', (isPressed: boolean) => {
                this.onPlateStateChange(plate.uuid, isPressed);
            });
        });
        this.refreshState();
    }

    private onPlateStateChange(uuid: string, isPressed: boolean) {
        this.plateStates.set(uuid, isPressed);
        this.refreshState();
    }

    private refreshState() {
        let allPressed = true;
        this.plateStates.forEach(val => { if (!val) allPressed = false; });

        // 💡 物理与视觉的终极切换：直接切换整个节点的显隐！
        // 隐藏的节点，其身上的 BoxCollider2D 会自动失效；显示的节点，其碰撞体会自动生效！
        if (this.defaultStateNode) this.defaultStateNode.active = !allPressed;
        if (this.activatedStateNode) this.activatedStateNode.active = allPressed;
    }
}