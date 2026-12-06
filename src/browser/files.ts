export function downloadYaml(name: string, source: string) {
  const url = URL.createObjectURL(new Blob([source], { type: "application/yaml;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url; link.download = `${name.replace(/[\\/:*?"<>|]/g, "_")}.yaml`;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
