# 使用官方 Bun 镜像
FROM oven/bun:1

# 设置工作目录
WORKDIR /app

# 复制 package.json 和 bun.lock (如果有)
COPY package.json bun.lock* ./

# 安装依赖
RUN bun install --production

# 复制源代码 和 配置文件
COPY index.ts tsconfig.json ./

# 暴露端口
EXPOSE 3000

# 启动命令
CMD ["bun", "run", "index.ts"]
