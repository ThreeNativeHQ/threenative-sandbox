export const route = [[-6,5,'Recover the field orders'],[16,-31,'Collect the signal book'],[-13,-55,'Find the missing courier'],[0,-92,'Deliver to the radio post']]
export const blocks=[]
for(let i=-18;i<=18;i++) for(let j=0;j<6;j++){
 const x=i*10+4*Math.sin(i*37+j*54)+3,z=15-13*j+3*Math.cos(i*43+j*73)
 if(route.every(([a,b])=>Math.hypot(a-x,b-z)>4))blocks.push([x,z])
}
export const wrecks=[[-27,-19],[25,-41],[-8,-71],[52,10],[-85,-4],[101,-38],[-38,63],[-101,-57],[134,44]]
export const craft=[[0,32,0],[-7.3,15.2,.64],[6.8,17.3,-.73]]
for(let i=-9;i<=9;i++){
 if(i!==-1&&i!==0&&i%5!==2)craft.push([i*21+10+Math.sin(i*4)*3,12+Math.sin(i*11)*5,Math.cos(i*32)*.46])
}
const solids=[...blocks.map(([x,z])=>[x,z,1.17]),...wrecks.map(([x,z])=>[x,z,2.45])]
for(const [x,z,angle] of craft)for(let offset=-4;offset<=4;offset+=2){
 solids.push([x+offset*Math.sin(angle),z+offset*Math.cos(angle),2.2])
}
export class Run{
 x=0;z=24;step=0;time=65;status='Running';energy=1;shock=0
 advance(dt,dx,dz,sprint=false){
 if(this.status!=='Running')return
 this.shock=Math.max(0,this.shock-dt)
 this.time-=dt
 if(this.time<=0){this.status='Time expired';return}
 const fast=sprint&&this.energy>0&&!!(dx||dz)
 this.energy=Math.max(0,Math.min(1,this.energy+dt*(fast?-.18:sprint?0:.09)))
 const stride=(fast?7:3.8)*(this.z>6?.68:1)*dt/Math.max(1,Math.hypot(dx,dz))
 this.x=Math.max(-55,Math.min(55,this.x+dx*stride))
 this.z=Math.max(-98,Math.min(28,this.z+dz*stride))
 for(const [a,b,radius] of solids){
 const x=this.x-a,z=this.z-b,d=Math.hypot(x,z)
 if(d<radius){this.x=a+radius*(d?x/d:1);this.z=b+radius*(d?z/d:0)}
 }
 const [x,z]=route[this.step]
 if(Math.hypot(this.x-x,this.z-z)<=(this.step===3?1.7:2.5)&&++this.step===route.length)this.status='Delivered'
 }
}
