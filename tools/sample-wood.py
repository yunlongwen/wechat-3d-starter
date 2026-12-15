from math import sin, tau
from pathlib import Path

from PIL import Image


def wood():
    image = Image.new("RGB", (512, 512))
    for row in range(image.height):
        seam = row % 128
        for column in range(image.width):
            wave = column * tau / image.width
            grain = row + 3 * sin(2 * wave + row / 32) + sin(5 * wave)
            tone = int(7 * sin(grain * 0.68) + 3 * sin(grain * 2.8) + 6 * sin(wave + row // 128))
            if seam < 4:
                tone = -45
            elif seam < 7:
                tone = 23
            image.putpixel((column, row), (210 + tone, 108 + tone, 59 + tone))
    return image


if __name__ == "__main__":
    target = Path(__file__).resolve().parents[1] / "client/assets/resources/wood.jpg"
    if target.exists():
        print("保留已有 wood.jpg")
    else:
        with target.open("xb") as output:
            wood().save(output, format="JPEG", quality=88)
        print("已生成示例木纹 wood.jpg")
