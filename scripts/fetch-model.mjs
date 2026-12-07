// Downloads the models the app runs on the user's device (speech recognition for lyrics,
// object detection for pictures) into public/models, so the app serves them itself and never
// contacts another server at runtime. Every file is pinned to one repository revision and
// checked against its SHA-256 before it is kept.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MODELS = [
  {
    // Whisper base with word timestamps (MIT), for lyrics.
    name: 'onnx-community/whisper-base_timestamped',
    revision: '608c49e61301901684bc36cac8f74b95ff6b5a8e',
    files: [
      ['config.json', 'f4d0608f7d918166da7edb3e188de5ef1bfe70d9802e785d271fd88111e9cf4b'],
      ['generation_config.json', '61070cf8de25b1e9256e8e102ded49d8d24a8369ed36ef84fdf21549e68125a0'],
      ['preprocessor_config.json', 'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d'],
      ['tokenizer.json', '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566'],
      ['tokenizer_config.json', '2e036e4dbacfdeb7242c7d4ec4149f4a16e86026048f94d1637e3a8ee9c6a573'],
      ['onnx/encoder_model_quantized.onnx', '2714484ebe1bae7c1646e8eadb768bb9d415cf11763466d21f23039a29c62e6f'],
      ['onnx/decoder_model_merged_quantized.onnx', 'cf9a8d5bcddc0917a0078135b484cedcaf44f28909cd91910abd29dced9171db'],
    ],
  },
  {
    // DETR panoptic segmentation by Facebook AI (Apache-2.0), for objects in pictures.
    name: 'Xenova/detr-resnet-50-panoptic',
    revision: 'ea24b2d4e0bfae31f0a1299ba3fb892a2df064de',
    files: [
      ['config.json', '10f5c1551ee51cce4f18025b364a068784def077f1d29fefab3359c7c0fe909e'],
      ['preprocessor_config.json', 'f40c5d0478854be4a19a29f58a80558b43d3055b42b8288742933d130937c55d'],
      ['onnx/model_fp16.onnx', 'afd9f02d864302d690356fd4bfcb2feed2397a1190bf46a7306cb430464d734a'],
    ],
  },
];

const models = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'models');
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

for (const { name, revision, files } of MODELS) {
  const root = join(models, ...name.split('/'));
  for (const [path, expected] of files) {
    const target = join(root, ...path.split('/'));
    const existing = await readFile(target).catch(() => null);
    if (existing && sha256(existing) === expected) {
      console.log(`ok       ${name}/${path}`);
      continue;
    }
    const url = `https://huggingface.co/${name}/resolve/${revision}/${path}`;
    const response = await fetch(url, { redirect: 'follow' });
    if (!response.ok) throw new Error(`${name}/${path}: HTTP ${response.status}`);
    const data = Buffer.from(await response.arrayBuffer());
    const actual = sha256(data);
    if (actual !== expected) throw new Error(`${name}/${path}: checksum mismatch (${actual})`);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(`${target}.part`, data);
    await rm(target, { force: true });
    await rename(`${target}.part`, target);
    console.log(`fetched  ${name}/${path} (${(data.length / 1e6).toFixed(1)} MB)`);
  }
}
console.log(`Models ready in ${models}`);
