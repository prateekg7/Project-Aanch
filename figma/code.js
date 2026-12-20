// Editable design frames for the sample Delhi shift.
const zones = [
  ["AIIMS Gate 3",10], ["Safdarjung Hospital gate",10],
  ["Sarai Kale Khan flyover",10], ["Kashmere Gate rickshaw stand",10],
  ["Yamuna Pushta Rain Basera",2], ["Sarai Kale Khan Rain Basera",2]
]
const paint = hex => [{type:"SOLID",color:{
  r:parseInt(hex.slice(0,2),16)/255,
  g:parseInt(hex.slice(2,4),16)/255,
  b:parseInt(hex.slice(4),16)/255
}}]
let font
function frame(parent,name,x,y,width,height,color,radius=16) {
  const node=figma.createFrame()
  parent.appendChild(node)
  node.name=name
  node.resize(width,height)
  node.x=x
  node.y=y
  node.fills=paint(color)
  node.cornerRadius=radius
  return node
}
function text(parent,value,x,y,size,color="FAFBF9",width) {
  const node=figma.createText()
  parent.appendChild(node)
  node.fontName=font
  node.fontSize=size
  node.characters=value
  node.fills=paint(color)
  if(width) {
    node.textAutoResize="HEIGHT"
    node.resize(width,node.height)
  }
  node.x=x
  node.y=y
  return node
}
function draw(width,x,y) {
  const mobile=width<700
  const gap=mobile?14:36
  const inner=width-2*gap
  const top=mobile?150:176
  const root=frame(figma.currentPage,mobile?"Mobile · Delhi":"Desktop · Delhi",x,y,width,mobile?1420:1170,"090B0A",0)
  text(root,"SheetLahar Santa",gap,22,mobile?19:24,"86E3B5")
  text(root,"Delhi    ▾",width-gap-80,24,16)
  text(root,"Coordinator war room",gap,76,mobile?28:42)
  text(root,"Track winter exposure and coordinate relief.",gap,mobile?114:136,14,"B6BCB8")
  const left=mobile?inner:Math.round(inner*.39)
  const priority=frame(root,"Priority stop",gap,top,left,mobile?210:346,"134A34")
  text(priority,"Highest-priority unmet need",20,mobile?22:60,14,"BCF3D4")
  text(priority,"AIIMS Gate 3",20,mobile?50:100,mobile?34:48)
  text(priority,"10 kits still needed. Open air · 5°C · AQI 361",20,mobile?101:174,14)
  const locate=frame(priority,"Locate",20,mobile?146:236,112,40,"FFFFFF",8)
  text(locate,"Locate stop",15,10,14,"103827")
  text(priority,"Try a scenario",156,mobile?156:246,14)
  const chart=frame(root,"Kit shortfall",mobile?gap:gap+left+16,mobile?top+222:top,mobile?inner:inner-left-16,346,"A21E39")
  text(chart,"Delhi kit shortfall",18,18,19)
  text(chart,"44 of 60",chart.width-93,20,16)
  const start=mobile?166:240
  const track=chart.width-start-50
  for(let i=0;i<=5;i++) frame(chart,"Grid line",start+track*i/5,61,1,222,"BE4D62",0)
  zones.forEach(([name,count],i)=>{
    const row=64+i*37
    text(chart,name,18,row,mobile?11:14,"FFFFFF",start-25)
    frame(chart,name+" · shortfall",start,row+5,track*count/10,11,"FAF5F3",2)
    text(chart,String(count),chart.width-35,row,14)
  })
  text(chart,"16 delivered       0 committed       44 unallocated",18,304,mobile?12:15)
  const bottom=chart.y+362
  const dispatch=frame(root,"Dispatch window",gap,bottom,inner,78,"171A18")
  text(dispatch,"Dispatch is open",16,13,17,"86E3B5")
  text(dispatch,"Visibility 800 m     ·     Forecast cutoff in 85 min",16,43,14)
  const list=frame(root,"Priority zones",gap,bottom+94,inner,275,"171A18")
  text(list,"Priority zones",18,14,21)
  zones.forEach(([name,count],i)=>{
    text(list,name,18,56+i*34,14)
    text(list,count+" kits",inner-74,56+i*34,14,"B6BCB8")
  })
  const footer=frame(root,"Footer",0,bottom+386,width,220,"101A15",0)
  text(footer,"SheetLahar Santa",gap,20,19)
  text(footer,"Back to top",width-gap-84,24,14,"86E3B5")
  text(footer,"War room      Be a Santa      Volunteer runner      Citizen pin",gap,58,mobile?12:14)
  text(footer,"Winter relief coordination in Delhi",gap,88,13,"B6BCB8")
  const dockWidth=mobile?inner:460
  const dock=frame(root,"Workspace dock",(width-dockWidth)/2,bottom+514,dockWidth,60,"202421",10)
  frame(dock,"Active workspace",4,4,dockWidth/4-8,52,"1A5F44",7)
  ;["War room","Be a Santa","Runner","Citizen pin"].forEach((name,i)=>{
    text(dock,name,12+i*dockWidth/4,20,mobile?12:15)
  })
  return root
}
async function run() {
  const available=await figma.listAvailableFontsAsync()
  const choice=available.find(f=>f.fontName.family==="Outfit" && f.fontName.style==="Regular")
  font=choice?choice.fontName:{family:"Inter",style:"Regular"}
  await figma.loadFontAsync(font)
  const center=figma.viewport.center
  const desktop=draw(1440,center.x-950,center.y-500)
  const mobile=draw(390,desktop.x+1500,desktop.y)
  figma.currentPage.selection=[desktop,mobile]
  figma.viewport.scrollAndZoomIntoView([desktop,mobile])
  figma.closePlugin("Created two editable dispatch designs.")
}
run().catch(error=>figma.closePlugin(String(error)))
