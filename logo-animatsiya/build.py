import sys
ed=open('/Users/zzz/.claude/plugins/synced/039d8dd1-7178-4bb6-9aae-e47974c5b56c_1d6b6d15-434d-4f69-8d1a-535415758baa/vizavi-motion-3d/skills/vizavi-motion-3d/assets/vizavi-editor.js',encoding='utf-8').read()
head='''<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8"><title>Qadam — логотип</title>
<style>html,body{margin:0;background:#0b1210;overflow:hidden}canvas{display:block}</style>
<script type="importmap">{"imports":{"three":"./three/three.module.js","three/addons/":"./three/addons/"}}</script>
</head><body>
<script type="module" src="./src/main.js"></script>
'''
open('scene.html','w',encoding='utf-8').write(head+'</body></html>\n')
open('panel.html','w',encoding='utf-8').write(head+'<script>\n'+ed.replace('</script>','<\\/script>')+'\n</script>\n</body></html>\n')
