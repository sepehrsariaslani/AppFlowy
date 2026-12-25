export type WorkerBlockCommand = {id:string;name:string;description?:string;icon?:string;command:string};

// The definitions endpoint already limits the list to the viewer's accessible workers.
export function workerBlockCommands(definitions:unknown):WorkerBlockCommand[] {
  if (!Array.isArray(definitions)) return [];
  return definitions.flatMap(def=>{
    const manifest=def?.manifest, block=manifest?.block;
    if (def?.kind!=='customBlock' || typeof def.id!=='string' || !block ||
        typeof block.name!=='string' || typeof block.slashCommand!=='string' ||
        !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(block.slashCommand) ||
        manifest.placements && (!Array.isArray(manifest.placements) || !manifest.placements.includes('block'))) return [];
    return [{id:def.id,name:block.name,command:block.slashCommand,
      ...(typeof block.description==='string' ? {description:block.description} : {}),
      ...(typeof block.icon==='string' ? {icon:block.icon} : {})}];
  });
}
